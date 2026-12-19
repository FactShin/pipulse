package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestDestination(t *testing.T) {
	for _, v := range []string{"http://example.com", "file:///etc/passwd", "https://10.0.0.1/", "https://[::1]", "https://example.com:4443", "pi.hole", "machine.local", "https://user:pass@example.com", "localhost", "https://01.01.01.01", "ftp://example.com"} {
		if _, e := siteURL(v); e == nil {
			t.Fatal(v)
		}
	}
	if v, e := siteURL("example.com/path?q=1#abc"); e != nil || v != "https://example.com/path?q=1" {
		t.Fatal(v)
	}
	for _, v := range []string{"10.0.0.1", "127.0.0.1", "::1", "169.254.169.254", "100.100.100.100", "172.31.0.1", "192.168.1.1", "198.18.0.1", "203.0.113.1", "0.0.0.0", "224.0.0.5", "255.255.255.255", "::ffff:192.168.1.1"} {
		if publicIP(netip.MustParseAddr(v)) {
			t.Fatal(v)
		}
	}
	if !publicIP(netip.MustParseAddr("1.1.1.1")) {
		t.Error("Expected public address")
	}
}
func TestSessionReused(t *testing.T) {
	var n atomic.Int32
	host := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/auth" && r.Method == "POST" {
			n.Add(1)
			fmt.Fprint(w, `{"session":{"valid":true,"sid":"fake"}}`)
			return
		}
		if r.Header.Get("X-FTL-SID") != "fake" {
			w.WriteHeader(401)
			return
		}
		if r.Method != "GET" {
			t.Error("Unexpected request")
		}
		fmt.Fprint(w, `{"ok":true}`)
	}))
	defer host.Close()
	pi := newPi(host.URL, "sample")
	for i := 0; i < 3; i++ {
		var out M
		if err := pi.get(context.Background(), "stats/summary", &out); err != nil || out["ok"] != true {
			t.Fatal(err)
		}
	}
	if n.Load() != 1 {
		t.Fatal(n.Load())
	}
}
func TestMinutesAndLog(t *testing.T) {
	now := time.Now().Unix()/60*60 + 30
	rows := []M{{"time": now - 4, "client": M{"ip": "1"}, "status": "FORWARDED"}, {"time": now - 6, "client": M{"ip": "1"}, "status": "GRAVITY_CNAME"}, {"time": now - 9, "client": M{"ip": "2"}, "status": "SPECIAL_DOMAIN"}}
	host := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		json.NewEncoder(w).Encode(M{"queries": rows, "recordsFiltered": len(rows)})
	}))
	defer host.Close()
	d := dashboard{pi: newPi(host.URL, "")}
	for i := 0; i < 2; i++ {
		bins, err := d.minutes(context.Background(), now)
		if err != nil || len(bins) != 61 || bins[60].Clients != 2 || bins[60].Blocked != 2 || bins[60].Total != 3 {
			t.Fatal(bins, err)
		}
	}
	data, err := d.pi.log(context.Background(), nil)
	if err != nil || data.Queries[0].Blocked || !data.Queries[1].Blocked {
		t.Fatal(data, err)
	}
}
func TestAccess(t *testing.T) {
	s := &server{key: "sample", port: "8731", dash: &dashboard{pi: newPi("http://example.com", "")}}
	call := func(remote, host, method, path, cookie, body, origin string, header bool) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, "http://"+host+path, strings.NewReader(body))
		r.RemoteAddr = remote + ":1111"
		dst := netip.MustParseAddrPort("10.1.1.10:8731")
		r = r.WithContext(context.WithValue(r.Context(), http.LocalAddrContextKey, addr{dst.String()}))
		if header {
			r.Header.Set("X-PiPulse", "1")
		}
		if cookie != "" {
			r.AddCookie(&http.Cookie{Name: "pipulse", Value: cookie})
		}
		r.Header.Set("Origin", origin)
		w := httptest.NewRecorder()
		s.ServeHTTP(w, r)
		return w
	}
	const h = "10.1.1.10:8731"
	const peer = "10.1.1.12"
	if call(peer, h, "GET", "/api/settings", "", "", "", true).Code != 401 {
		t.Fatal("missing token")
	}
	if call(peer, h, "GET", "/api/settings", "sample", "", "", false).Code != 403 {
		t.Fatal("missing header")
	}
	if call(peer, "attacker.test:8731", "GET", "/api/settings", "sample", "", "", true).Code != 403 {
		t.Fatal("bad host")
	}
	if call(peer, h, "GET", "/api/settings", "sample", "", "https://example.com", true).Code != 403 {
		t.Fatal("bad origin")
	}
	if call("1.1.1.1", h, "GET", "/api/settings", "sample", "", "", true).Code != 403 {
		t.Fatal("public address")
	}
	if call(peer, h, "POST", "/api/pair", "", `{"key":"sample"}`, "", true).Header().Get("Set-Cookie") == "" {
		t.Fatal("pairing failed")
	}
	if call(peer, h, "GET", "/api/settings", "sample", "", "", true).Code != 200 {
		t.Fatal("pairing")
	}
	for _, route := range []string{"/api/scan", "/api/share"} {
		if call(peer, h, "POST", route, "sample", "{}", "", true).Code != 403 {
			t.Fatal("remote actions")
		}
	}
}

type addr struct{ v string }

func (a addr) Network() string { return "tcp" }
func (a addr) String() string  { return a.v }
