package main

import (
	"crypto/rand"
	"crypto/subtle"
	"embed"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

//go:embed web
var app embed.FS

type server struct {
	dash            *dashboard
	assets          http.Handler
	mu              sync.Mutex
	port, key, file string
	extra           []*http.Server
	links           []string
	scan            chan struct{}
}

func send(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}
func fail(w http.ResponseWriter, status int, msg string) { send(w, status, M{"error": msg}) }
func address(s string) netip.Addr {
	host, _, _ := net.SplitHostPort(s)
	a, _ := netip.ParseAddr(host)
	return a.Unmap()
}
func private(ip netip.Addr) bool {
	return ip.IsPrivate() || netip.MustParsePrefix("100.64.0.0/10").Contains(ip)
}
func (s *server) listener() *http.Server {
	return &http.Server{Handler: s, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 100 * time.Second, IdleTimeout: 65 * time.Second, MaxHeaderBytes: 16384}
}
func (s *server) share(on bool) (M, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, srv := range s.extra {
		srv.Close()
	}
	s.key = ""
	s.links = nil
	s.extra = nil
	if !on {
		if s.file != "" {
			os.Remove(s.file)
		}
		return M{"links": []string{}}, nil
	}
	var b [18]byte
	rand.Read(b[:])
	key := hex.EncodeToString(b[:])
	if s.file != "" {
		old, _ := os.ReadFile(s.file)
		if v := strings.TrimSpace(string(old)); len(v) == 36 {
			key = v
		}
		if err := os.WriteFile(s.file, []byte(key+"\n"), 0600); err != nil {
			return nil, err
		}
	}
	addrs, _ := net.InterfaceAddrs()
	for _, a := range addrs {
		prefix, err := netip.ParsePrefix(a.String())
		if err != nil {
			continue
		}
		ip := prefix.Addr().Unmap()
		if !ip.Is4() || !private(ip) {
			continue
		}
		l, err := net.Listen("tcp4", net.JoinHostPort(ip.String(), s.port))
		if err != nil {
			continue
		}
		srv := s.listener()
		s.extra = append(s.extra, srv)
		s.links = append(s.links, "http://"+l.Addr().String()+"/#pair="+key)
		go srv.Serve(l)
	}
	if len(s.links) == 0 {
		return nil, fmt.Errorf("No private IPv4 interface is available. Connect to Wi-Fi or Ethernet and try again.")
	}
	s.key = key
	return M{"links": s.links}, nil
}
func equal(a, b string) bool { return b != "" && subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1 }
func (s *server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	src := address(r.RemoteAddr)
	dst := address(r.Context().Value(http.LocalAddrContextKey).(net.Addr).String())
	local := src.IsLoopback() && dst.IsLoopback()
	host, port, _ := net.SplitHostPort(r.Host)
	if (!local && (!private(src) || !private(dst))) || port != s.port || (host != dst.String() && !(local && host == "localhost")) {
		http.Error(w, "Use the dashboard address", 403)
		return
	}
	h := w.Header()
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Referrer-Policy", "no-referrer")
	h.Set("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
	h.Set("Cross-Origin-Resource-Policy", "same-origin")
	if !strings.HasPrefix(r.URL.Path, "/api/") {
		h.Set("Cache-Control", "no-cache")
		s.assets.ServeHTTP(w, r)
		return
	}
	if r.Header.Get("X-PiPulse") != "1" || (r.Header.Get("Origin") != "" && r.Header.Get("Origin") != "http://"+r.Host) {
		fail(w, 403, "Open PiPulse directly.")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 32768)
	s.mu.Lock()
	key, links := s.key, s.links
	s.mu.Unlock()
	if r.URL.Path == "/api/pair" && r.Method == "POST" {
		var body struct{ Key string }
		if json.NewDecoder(r.Body).Decode(&body) != nil || !equal(body.Key, key) {
			fail(w, 401, "Pairing link expired. Scan the current QR code on the host.")
			return
		}
		http.SetCookie(w, &http.Cookie{Name: "pipulse", Value: key, Path: "/", HttpOnly: true, SameSite: http.SameSiteStrictMode, MaxAge: 60 * 60 * 24 * 180})
		send(w, 200, true)
		return
	}
	c, _ := r.Cookie("pipulse")
	if !local && (c == nil || !equal(c.Value, key)) {
		fail(w, 401, "Scan the QR code in PiPulse settings to pair this device.")
		return
	}
	switch r.Method + " " + r.URL.Path {
	case "GET /api/settings":
		result := M{"local": local, "browser": local && browserPath() != "", "host": s.dash.pi.base}
		if local {
			result["links"] = links
			result["persistent"] = s.file != ""
		}
		send(w, 200, result)
	case "POST /api/share":
		if !local {
			fail(w, 403, "Open settings on the host.")
			return
		}
		var req struct{ Enable bool }
		if json.NewDecoder(r.Body).Decode(&req) != nil {
			fail(w, 400, "Invalid request.")
			return
		}
		data, err := s.share(req.Enable)
		if err != nil {
			fail(w, 503, err.Error())
			return
		}
		send(w, 200, data)
	case "GET /api/dashboard":
		data, err := s.dash.read()
		if err != nil {
			msg := "Cannot reach Pi-hole. Check the host address and network connection."
			if strings.Contains(err.Error(), "401") || strings.Contains(err.Error(), "authentication") {
				msg = "Pi-hole needs a valid app password. Set PIHOLE_PASSWORD on the host and restart PiPulse."
			}
			fail(w, 502, msg)
			return
		}
		send(w, 200, data)
	case "GET /api/log":
		q := r.URL.Query()
		args := url.Values{"length": {"50"}}
		if start, _ := strconv.Atoi(q.Get("start")); start > 0 && start < 1000000 {
			args.Set("start", strconv.Itoa(start))
		}
		if t, _ := strconv.ParseInt(q.Get("until"), 10, 64); t > 0 {
			args.Set("until", fmt.Sprint(t))
		}
		if domain := strings.TrimSpace(q.Get("domain")); domain != "" && len(domain) < 255 {
			args.Set("domain", "*"+domain+"*")
		}
		if ip, e := netip.ParseAddr(q.Get("client")); e == nil {
			args.Set("client", ip.String())
		}
		switch q.Get("filter") {
		case "blocked":
			args.Set("upstream", "blocklist")
		case "cached":
			args.Set("upstream", "cache")
		case "forwarded":
			args.Set("status", "FORWARDED")
		}
		results, err := s.dash.pi.log(r.Context(), args)
		if err != nil {
			fail(w, 502, "Could not read the query log.")
			return
		}
		send(w, 200, results)
	case "POST /api/scan":
		if !local {
			fail(w, 403, "Run a comparison on the host.")
			return
		}
		s.inspect(w, r)
	case "POST /api/check":
		var req struct{ Domains []string }
		if json.NewDecoder(r.Body).Decode(&req) != nil || len(req.Domains) > 120 {
			fail(w, 400, "Check up to 120 domains at once.")
			return
		}
		send(w, 200, s.check(r.Context(), req.Domains))
	default:
		fail(w, 404, "Unknown route.")
	}
}
func openBrowser(port string, display bool) {
	target := "http://127.0.0.1:" + port + "/"
	if display {
		target += "?display"
	}
	if runtime.GOOS == "windows" {
		exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", target).Start()
	} else {
		exec.Command("xdg-open", target).Start()
	}
}

func main() {
	defaultHost := os.Getenv("PIHOLE_URL")
	if defaultHost == "" && runtime.GOOS == "windows" {
		path, _ := os.Executable()
		raw, _ := os.ReadFile(filepath.Join(filepath.Dir(path), "host.txt"))
		defaultHost = strings.TrimSpace(string(raw))
	}
	if defaultHost == "" {
		defaultHost = "http://pi.hole"
	}
	host := flag.String("pihole", defaultHost, "Pi-hole v6 web origin")
	port := flag.String("port", "8731", "Local dashboard port")
	file := flag.String("pair-file", "", "Enable private network access with a persistent pairing key")
	state := flag.String("state", "", "Remember sharing only after explicitly enabled in Settings")
	show := flag.Bool("open", runtime.GOOS == "windows", "Open the dashboard")
	display := flag.Bool("display", false, "Open display mode")
	flag.Parse()
	if n, err := strconv.Atoi(*port); err != nil || n < 1 || n > 65535 {
		log.Fatal("Invalid port")
	}
	force := *file != ""
	if !force {
		*file = *state
	}
	u, e := url.Parse(*host)
	if e != nil || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || (u.Scheme != "http" && u.Scheme != "https") {
		log.Fatal("Invalid Pi-hole origin")
	}
	assets, _ := fs.Sub(app, "web")
	s := &server{dash: &dashboard{pi: newPi(*host, os.Getenv("PIHOLE_PASSWORD"))}, assets: http.FileServer(http.FS(assets)), port: *port, file: *file, scan: make(chan struct{}, 1)}
	l, err := net.Listen("tcp4", "127.0.0.1:"+*port)
	if err != nil {
		if *show || *display {
			openBrowser(*port, *display)
		}
		log.Fatal(err)
	}
	if _, stat := os.Stat(*file); force || (*file != "" && stat == nil) {
		if _, err := s.share(true); err != nil {
			log.Print(err)
		}
	}
	log.Printf("PiPulse at http://%s/", l.Addr())
	if *show || *display {
		openBrowser(*port, *display)
	}
	log.Fatal(s.listener().Serve(l))
}
