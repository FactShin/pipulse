package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/chromedp/cdproto/browser"
	"github.com/chromedp/cdproto/network"
	"github.com/chromedp/chromedp"
)

func browserPath() string {
	for _, p := range []string{"google-chrome", "chromium", "chromium-browser", "msedge"} {
		if v, e := exec.LookPath(p); e == nil {
			return v
		}
	}
	if runtime.GOOS == "windows" {
		for _, root := range []string{"ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"} {
			for _, b := range []string{"Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe"} {
				if os.Getenv(root) == "" {
					continue
				}
				f := filepath.Join(os.Getenv(root), b)
				if _, err := os.Stat(f); err == nil {
					return f
				}
			}
		}
	}
	return ""
}

var hostname = regexp.MustCompile(`^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$`)

func validDomain(s string) bool {
	if len(s) > 253 || !hostname.MatchString(s) {
		return false
	}
	for _, suf := range []string{".localhost", ".local", ".internal", ".lan", ".home", ".arpa", ".test", ".onion", ".invalid", ".ts.net", ".localdomain", ".corp"} {
		if strings.HasSuffix(s, suf) {
			return false
		}
	}
	return s != "pi.hole"
}
func publicIP(a netip.Addr) bool {
	if !a.Is4() || !a.IsGlobalUnicast() || private(a) {
		return false
	}
	for _, s := range []string{"0.0.0.0/8", "192.0.0.0/24", "192.0.2.0/24", "192.88.99.0/24", "198.18.0.0/15", "198.51.100.0/24", "203.0.113.0/24", "240.0.0.0/4", "168.63.129.16/32"} {
		if netip.MustParsePrefix(s).Contains(a) {
			return false
		}
	}
	return true
}

func (s *server) check(ctx context.Context, domains []string) map[string]string {
	res := map[string]string{}
	var lock sync.Mutex
	var wg sync.WaitGroup
	limit := make(chan struct{}, 4)
	ctx, cancel := context.WithTimeout(ctx, 12*time.Second)
	defer cancel()
	for _, d := range domains {
		if !validDomain(d) {
			continue
		}
		limit <- struct{}{}
		wg.Go(func() {
			defer func() { <-limit }()
			var result struct {
				Search struct {
					Domains, Gravity []struct {
						Type    string
						Enabled bool
					}
				}
			}
			v := "No match"
			if err := s.dash.pi.get(ctx, "search/"+d, &result); err != nil {
				v = "Unknown"
			} else {
				for _, item := range append(result.Search.Domains, result.Search.Gravity...) {
					if !item.Enabled {
						continue
					}
					if item.Type == "allow" {
						v = "Allow rule"
						break
					}
					if item.Type == "deny" || item.Type == "block" {
						v = "Block rule"
					}
				}
			}
			lock.Lock()
			res[d] = v
			lock.Unlock()
		})
	}
	wg.Wait()
	return res
}

// This proxy is temporary, loopback-only and CONNECT-only. TLS stays end-to-end.
// Resolve once and dial a vetted numeric IPv4 address for every connection.
type tunnel struct {
	ctx      context.Context
	resolver *net.Resolver
	mu       sync.Mutex
	hosts    map[string]*answer
}
type answer struct {
	ip    string
	ready chan struct{}
}

var dohClient = &http.Client{Timeout: 6 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }, Transport: &http.Transport{MaxConnsPerHost: 8, ForceAttemptHTTP2: true, IdleConnTimeout: 30 * time.Second}}

func (t *tunnel) lookup(name string) string {
	t.mu.Lock()
	if ans, ok := t.hosts[name]; ok {
		t.mu.Unlock()
		<-ans.ready
		return ans.ip
	}
	if len(t.hosts) >= 160 {
		t.mu.Unlock()
		return ""
	}
	a := &answer{ready: make(chan struct{})}
	t.hosts[name] = a
	t.mu.Unlock()
	defer close(a.ready)
	ctx, cancel := context.WithTimeout(t.ctx, 6*time.Second)
	defer cancel()
	if t.resolver != nil {
		addrs, _ := t.resolver.LookupNetIP(ctx, "ip4", name+".")
		for _, addr := range addrs {
			if publicIP(addr.Unmap()) {
				a.ip = addr.Unmap().String()
				break
			}
		}
	} else {
		req, _ := http.NewRequestWithContext(ctx, "GET", "https://cloudflare-dns.com/dns-query?type=A&name="+url.QueryEscape(name), nil)
		req.Header.Set("accept", "application/dns-json")
		res, e := dohClient.Do(req)
		if e == nil {
			defer res.Body.Close()
			var out struct {
				Answer []struct {
					Type int
					Data string
				}
			}
			if json.NewDecoder(io.LimitReader(res.Body, 65536)).Decode(&out) == nil {
				for _, v := range out.Answer {
					addr, err := netip.ParseAddr(v.Data)
					if err == nil && v.Type == 1 && publicIP(addr) {
						a.ip = v.Data
						break
					}
				}
			}
		}
	}
	return a.ip
}
func (t *tunnel) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	name, port, err := net.SplitHostPort(r.Host)
	if err != nil || r.Method != "CONNECT" || port != "443" || !validDomain(name) {
		w.WriteHeader(403)
		return
	}
	ip := t.lookup(name)
	if ip == "" {
		w.WriteHeader(502)
		return
	}
	upstream, err := (&net.Dialer{Timeout: 6 * time.Second}).DialContext(t.ctx, "tcp4", net.JoinHostPort(ip, "443"))
	if err != nil {
		w.WriteHeader(502)
		return
	}
	defer upstream.Close()
	client, rw, err := w.(http.Hijacker).Hijack()
	if err != nil {
		return
	}
	defer client.Close()
	stop := context.AfterFunc(t.ctx, func() { client.Close(); upstream.Close() })
	defer stop()
	io.WriteString(client, "HTTP/1.1 200 Connection Established\r\n\r\n")
	go func() { io.Copy(upstream, rw); upstream.Close() }()
	io.Copy(client, upstream)
}

type visit struct {
	Image    []byte         `json:"image,omitempty"`
	Requests map[string]int `json:"requests"`
	Loaded   map[string]int `json:"loaded"`
	Slots    []struct {
		Label  string `json:"label"`
		Domain string `json:"domain"`
	} `json:"slots"`
	Error string `json:"error,omitempty"`
}

const markSlots = `(()=>{
 const slots=[];
 const match=/(^|[\s_-])(ads?|adslot|adunit|adblock|advert|adsense|advertisement|sponsored|dfp|gpt-ad|banner-ad)([\s_-]|$)|doubleclick|googlesyndication|adservice|amazon-adsystem|google_ads/i;
 let seen=[];
 for (const el of document.querySelectorAll('iframe,ins,div,aside,section,[data-ad-slot],img')){
   const r=el.getBoundingClientRect(),label=[el.id,el.className,el.title,el.getAttribute('aria-label'),el.src,el.hasAttribute('data-ad-slot')?'adslot':''].join(' ');
   if(r.width<24||r.height<12||r.width*r.height>900000||r.bottom<=0||r.top>=1800||!match.test(label)||seen.some(p=>p.contains(el))||slots.length>=24)continue;
   seen.push(el);
   const candidate=el.src||el.querySelector('iframe[src],img[src]')?.src;
   let domain='';try{domain=new URL(candidate).hostname}catch{}
   const tag=(el.id||el.title||el.getAttribute('aria-label')||el.className||el.tagName).toString().slice(0,68);
   slots.push({label:tag,domain});
   const box=document.createElement('div');box.style.cssText='position:absolute;pointer-events:none;z-index:2147483647;box-sizing:border-box;outline:3px solid #ff407b;background:#ff407b25;left:'+(r.left+scrollX)+'px;top:'+(r.top+scrollY)+'px;width:'+r.width+'px;height:'+r.height+'px;';
   const badge=document.createElement('span');badge.style.cssText='font:bold 16px sans-serif;background:#ca1550;color:white;padding:4px 7px;';badge.textContent='#'+slots.length;box.appendChild(badge);document.body.appendChild(box);
 }
 return slots;
})()`

func (s *server) visit(parent context.Context, site string, filtered bool) *visit {
	v := &visit{Requests: map[string]int{}, Loaded: map[string]int{}}
	ctx, done := context.WithTimeout(parent, 31*time.Second)
	defer done()
	t := &tunnel{ctx: ctx, hosts: map[string]*answer{}}
	if filtered {
		u, _ := url.Parse(s.dash.pi.base)
		t.resolver = &net.Resolver{PreferGo: true, Dial: func(ctx context.Context, network, _ string) (net.Conn, error) {
			return (&net.Dialer{Timeout: 4 * time.Second}).DialContext(ctx, network, net.JoinHostPort(u.Hostname(), "53"))
		}}
	}
	l, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		v.Error = "Cannot open temporary browser connection."
		return v
	}
	p := http.Server{Handler: t, ReadHeaderTimeout: 5 * time.Second}
	go p.Serve(l)
	defer p.Close()
	opts := []chromedp.ExecAllocatorOption{chromedp.ExecPath(browserPath()), chromedp.NoFirstRun, chromedp.NoDefaultBrowserCheck, chromedp.Headless, chromedp.ProxyServer("http://" + l.Addr().String()),
		chromedp.Flag("proxy-bypass-list", "<-loopback>"), chromedp.Flag("disable-quic", true), chromedp.Flag("disable-extensions", true), chromedp.Flag("disable-background-networking", true), chromedp.Flag("disable-sync", true), chromedp.Flag("disable-dev-shm-usage", true), chromedp.Flag("force-webrtc-ip-handling-policy", "disable_non_proxied_udp"), chromedp.Flag("host-resolver-rules", "MAP * ~NOTFOUND, EXCLUDE 127.0.0.1")}
	alloc, stop := chromedp.NewExecAllocator(ctx, opts...)
	defer stop()
	br, closeBrowser := chromedp.NewContext(alloc)
	defer closeBrowser()
	var mu sync.Mutex
	count := func(raw string, m map[string]int) {
		if u, e := url.Parse(raw); e == nil && u.Scheme == "https" && validDomain(u.Hostname()) {
			mu.Lock()
			defer mu.Unlock()
			if len(m) < 200 || m[u.Hostname()] > 0 {
				m[u.Hostname()]++
			}
		}
	}
	chromedp.ListenTarget(br, func(ev any) {
		switch e := ev.(type) {
		case *network.EventRequestWillBeSent:
			count(e.Request.URL, v.Requests)
		case *network.EventResponseReceived:
			if e.Response.Status >= 200 && e.Response.Status < 400 {
				count(e.Response.URL, v.Loaded)
			}
		}
	})
	err = chromedp.Run(br, network.Enable(), browser.SetDownloadBehavior(browser.SetDownloadBehaviorBehaviorDeny), chromedp.EmulateViewport(1280, 1800), chromedp.Navigate(site), chromedp.Sleep(3*time.Second), chromedp.Evaluate(markSlots, &v.Slots), chromedp.CaptureScreenshot(&v.Image))
	if err != nil {
		v.Error = "Page could not load. Check DNS, browser support or site restrictions."
	}
	return v
}
func siteURL(raw string) (string, error) {
	raw = strings.TrimSpace(raw)
	if !strings.Contains(raw, "://") {
		raw = "https://" + raw
	}
	u, e := url.Parse(raw)
	if e != nil || len(raw) > 2048 || u.Scheme != "https" || u.User != nil || u.Port() != "" || !validDomain(strings.ToLower(u.Hostname())) {
		return "", errors.New("Enter a public HTTPS site with no port or sign-in details.")
	}
	u.Fragment = ""
	return u.String(), nil
}
func (s *server) inspect(w http.ResponseWriter, r *http.Request) {
	var input struct{ URL string }
	if json.NewDecoder(r.Body).Decode(&input) != nil {
		fail(w, 400, "Enter a website.")
		return
	}
	site, e := siteURL(input.URL)
	if e != nil {
		fail(w, 400, e.Error())
		return
	}
	if browserPath() == "" {
		fail(w, 503, "Install Chrome, Chromium or Edge on the host, or import a HAR.")
		return
	}
	select {
	case s.scan <- struct{}{}:
		defer func() { <-s.scan }()
	default:
		fail(w, 429, "Another comparison is running.")
		return
	}
	filtered := s.visit(r.Context(), site, true)
	if r.Context().Err() != nil {
		return
	}
	direct := s.visit(r.Context(), site, false)
	send(w, 200, M{"filtered": filtered, "direct": direct})
}
