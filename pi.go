package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

type M = map[string]any
type piClient struct {
	base, password, sid string
	lock                sync.Mutex
	http                *http.Client
}

func newPi(base, password string) *piClient {
	return &piClient{base: strings.TrimRight(base, "/"), password: password, http: &http.Client{
		Timeout:       7 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}}
}

func (p *piClient) request(ctx context.Context, path, sid string, body io.Reader, out any) (int, error) {
	method := "GET"
	if body != nil {
		method = "POST"
	}
	req, err := http.NewRequestWithContext(ctx, method, p.base+"/api/"+path, body)
	if err != nil {
		return 0, err
	}
	if sid != "" {
		req.Header.Set("X-FTL-SID", sid)
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := p.http.Do(req)
	if err != nil {
		return 0, err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return res.StatusCode, fmt.Errorf("Pi-hole HTTP %d", res.StatusCode)
	}
	return 200, json.NewDecoder(io.LimitReader(res.Body, 16<<20)).Decode(out)
}
func (p *piClient) get(ctx context.Context, path string, out any) error {
	p.lock.Lock()
	sid := p.sid
	p.lock.Unlock()
	code, err := p.request(ctx, path, sid, nil, out)
	if code != 401 || p.password == "" {
		return err
	}
	p.lock.Lock()
	if sid == p.sid {
		var auth struct {
			Session struct {
				Sid   string
				Valid bool
			}
		}
		data, _ := json.Marshal(M{"password": p.password})
		_, e := p.request(ctx, "auth", "", strings.NewReader(string(data)), &auth)
		if e != nil || !auth.Session.Valid || auth.Session.Sid == "" {
			p.lock.Unlock()
			return errors.New("Pi-hole authentication failed")
		}
		p.sid = auth.Session.Sid
	}
	sid = p.sid
	p.lock.Unlock()
	_, err = p.request(ctx, path, sid, nil, out)
	return err
}

type query struct {
	ID     int64   `json:"id"`
	Time   float64 `json:"time"`
	Domain string  `json:"domain"`
	Type   string  `json:"type"`
	Status string  `json:"status"`
	Client struct {
		IP   string `json:"ip"`
		Name string `json:"name"`
	} `json:"client"`
	Reply struct {
		Time float64 `json:"time"`
		Type string  `json:"type"`
	} `json:"reply"`
	Upstream string `json:"upstream"`
	Cname    string `json:"cname"`
	Blocked  bool   `json:"blocked"`
}

func blocked(s string) bool {
	return strings.HasPrefix(s, "GRAVITY") || strings.HasPrefix(s, "REGEX") || strings.HasPrefix(s, "DENYLIST") || strings.HasPrefix(s, "EXTERNAL_BLOCKED") || s == "SPECIAL_DOMAIN"
}

type page struct {
	Queries []query `json:"queries"`
	Count   int     `json:"recordsFiltered"`
}

func (p *piClient) log(ctx context.Context, params url.Values) (page, error) {
	var res page
	err := p.get(ctx, "queries?"+params.Encode(), &res)
	for i, q := range res.Queries {
		res.Queries[i].Blocked = blocked(q.Status)
	}
	return res, err
}

type bin struct {
	Timestamp int64 `json:"timestamp"`
	Total     int   `json:"total"`
	Blocked   int   `json:"blocked"`
	Clients   int   `json:"clients"`
}
type dashboard struct {
	pi       *piClient
	mu       sync.Mutex
	snapshot M
	last     time.Time
	recent   []bin
}

func (d *dashboard) minutes(ctx context.Context, now int64) ([]bin, error) {
	// Re-read the last two minutes to include late replies. Never persist raw DNS records.
	end := now / 60 * 60
	start := end - 3600
	from := start
	if n := len(d.recent); n > 0 && d.recent[n-1].Timestamp <= end && d.recent[n-1].Timestamp-60 > start {
		from = d.recent[n-1].Timestamp - 60
	}
	buckets := make([]bin, 61)
	clients := make([]map[string]bool, 61)
	for i := range buckets {
		buckets[i].Timestamp = start + int64(i)*60
		clients[i] = map[string]bool{}
	}
	for _, v := range d.recent {
		if v.Timestamp >= start && v.Timestamp < from {
			buckets[(v.Timestamp-start)/60] = v
		}
	}
	// Fixed end and cursor keep paging stable as new queries arrive.
	args := url.Values{"from": {fmt.Sprint(from)}, "until": {fmt.Sprint(now)}, "length": {"2000"}}
	offset := 0
	for {
		args.Set("start", fmt.Sprint(offset))
		var records struct {
			Queries []struct {
				Time   float64
				Status string
				Client struct{ IP string }
			}
			RecordsFiltered int
			Cursor          int64
		}
		if err := d.pi.get(ctx, "queries?"+args.Encode(), &records); err != nil {
			return nil, err
		}
		if offset == 0 && records.Cursor > 0 {
			args.Set("cursor", fmt.Sprint(records.Cursor))
		}
		for _, q := range records.Queries {
			t := int64(q.Time)
			if t < from || t > end+59 {
				continue
			}
			i := (t - start) / 60
			buckets[i].Total++
			if blocked(q.Status) {
				buckets[i].Blocked++
			}
			clients[i][q.Client.IP] = true
			buckets[i].Clients = len(clients[i])
		}
		offset += len(records.Queries)
		if offset >= records.RecordsFiltered {
			break
		}
		if offset >= 24000 || len(records.Queries) == 0 {
			return nil, errors.New("using aggregate history")
		}
	}
	d.recent = buckets
	return buckets, nil
}
func (d *dashboard) read() (M, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	if time.Since(d.last) < 7*time.Second {
		return d.snapshot, nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), 14*time.Second)
	defer cancel()
	var s M
	if err := d.pi.get(ctx, "stats/summary", &s); err != nil {
		return nil, err
	}
	now := time.Now()
	data := M{"summary": s, "updated": now.Unix(), "host": d.pi.base}
	var wg sync.WaitGroup
	var mu sync.Mutex
	paths := map[string]string{"history": "history", "domains": "stats/top_domains?blocked=true&count=50", "allowed": "stats/top_domains?count=50", "clients": "stats/top_clients?count=500", "denied": "stats/top_clients?blocked=true&count=500", "dns": "dns/blocking", "system": "info/system", "sensors": "info/sensors", "version": "info/version", "upstreams": "stats/upstreams"}
	var missing []string
	for k, path := range paths {
		if (k == "version" || k == "sensors") && d.snapshot[k] != nil && d.last.Unix()/60 == now.Unix()/60 {
			mu.Lock()
			data[k] = d.snapshot[k]
			mu.Unlock()
			continue
		}
		wg.Go(func() {
			var r M
			e := d.pi.get(ctx, path, &r)
			mu.Lock()
			defer mu.Unlock()
			if e != nil {
				missing = append(missing, k)
				return
			}
			if k == "sensors" {
				if m, ok := r["sensors"].(map[string]any); ok {
					delete(m, "list")
				}
			}
			data[k] = r
		})
	}
	wg.Go(func() {
		b, err := d.minutes(ctx, now.Unix())
		mu.Lock()
		defer mu.Unlock()
		if err == nil {
			data["minutes"] = b
		}
	})
	wg.Wait()
	data["missing"] = missing
	d.snapshot = data
	d.last = now
	return data, nil
}
