# BoronTeX standalone server — same as `python -m http.server`, but sends
# `charset=utf-8` for every text response (HTML/JS/CSS/TXT/JSON/SVG).
#
# WHY THIS FILE EXISTS: plain http.server sends no charset, so browsers guess
# Windows-1252 and every non-ASCII character in the app (checkmarks, em-dashes,
# ellipsis, emoji) renders as mojibake like "â€"" or "Â©". On the hosted site
# this never happens because the platform serves UTF-8. Run this instead of
# `python -m http.server` when serving the unzipped folder locally.
#
# Usage:  python serve.py [port]     (default port 8000)
# Then open http://localhost:8000 in a browser.
import posixpath
import sys
import urllib.error
import urllib.parse
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

# Standalone AI proxy. WHY THIS EXISTS: the free AI service sometimes answers
# browser requests that carry an http:// Origin with a bot-check 403, while the
# identical request WITHOUT an Origin header (e.g. from a file:// page, or from
# this server-side forwarder) goes through. Python sends no Origin header, so on
# localhost the app routes its free-lane AI traffic through these same-origin
# endpoints and falls back to direct fetch when they are absent or fail:
#   GET /__borontex_ping                          -> "ok" (presence probe)
#   GET /__borontex_ai?q=<prompt>                -> text answer (upstream GET)
#   GET /__borontex_img?prompt=..&w=..&h=..&seed=.. -> image bytes
# The hosted page never calls these (the app only enables them on localhost).
AI_TEXT_UPSTREAM = "https://text.pollinations.ai/{q}?model=openai&private=true"
AI_IMAGE_UPSTREAM = "https://image.pollinations.ai/prompt/{q}?width={w}&height={h}{seed}&nologo=true&private=true"
PROXY_TIMEOUT = 150
PROXY_MAX_BYTES = 12 * 1024 * 1024


def proxy_forward(target_url, fallback_type):
    req = urllib.request.Request(
        target_url,
        headers={"User-Agent": "BoronTeX-standalone/1.0", "Accept": "*/*"},
    )
    try:
        with urllib.request.urlopen(req, timeout=PROXY_TIMEOUT) as resp:
            return (resp.status, resp.headers.get("Content-Type", fallback_type),
                    resp.read(PROXY_MAX_BYTES))
    except urllib.error.HTTPError as e:
        try:
            body = e.read(64 * 1024)
        except Exception:
            body = b""
        return (e.code, "text/plain; charset=utf-8", body)
    except Exception as e:
        return (502, "text/plain; charset=utf-8",
                ("proxy error: %s" % e).encode("utf-8", "replace"))


def proxy_reply(handler, status, content_type, body):
    try:
        handler.send_response(status)
        handler.send_header("Content-Type", content_type)
        handler.send_header("Content-Length", str(len(body)))
        handler.send_header("Cache-Control", "no-store")
        handler.end_headers()
        handler.wfile.write(body)
    except Exception:
        pass


class UTF8Handler(SimpleHTTPRequestHandler):
    # Fix two wrong/missing mappings as well: .js must be JavaScript
    # (some systems report it as text/plain, which browsers refuse to run
    # as a script) and .css must be text/css.
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".css": "text/css",
        ".json": "application/json",
    }

    def send_header(self, keyword, value):
        if keyword == "Content-Type" and value.split(";")[0].strip() in (
            "text/html",
            "text/javascript",
            "text/css",
            "text/plain",
            "text/markdown",
            "application/json",
            "application/javascript",
            "image/svg+xml",
        ):
            value = value.split(";")[0].strip() + "; charset=utf-8"
        super().send_header(keyword, value)

    def log_message(self, *args):
        # Quieter console: one short line per request instead of the default.
        try:
            sys.stderr.write("GET %s\n" % (args[1] if len(args) > 1 else ""))
        except Exception:
            pass

    def do_GET(self):
        try:
            parts = urllib.parse.urlsplit(self.path)
            if parts.path == "/__borontex_ping":
                return proxy_reply(self, 200, "text/plain; charset=utf-8", b"ok")
            if parts.path in ("/__borontex_ai", "/__borontex_img"):
                q = urllib.parse.parse_qs(parts.query)
                if parts.path == "/__borontex_ai":
                    prompt = (q.get("q", [""])[0] or "")[:60000]
                    if not prompt.strip():
                        return proxy_reply(self, 400, "text/plain; charset=utf-8",
                                           b"missing q")
                    target = AI_TEXT_UPSTREAM.format(
                        q=urllib.parse.quote(prompt, safe=""))
                    status, ctype, body = proxy_forward(
                        target, "text/plain; charset=utf-8")
                    return proxy_reply(self, status, ctype, body)
                prompt = (q.get("prompt", [""])[0] or "")[:1500]
                if not prompt.strip():
                    return proxy_reply(self, 400, "text/plain; charset=utf-8",
                                       b"missing prompt")
                try:
                    w = max(64, min(1024, int(q.get("w", ["512"])[0] or 512)))
                except ValueError:
                    w = 512
                try:
                    h = max(64, min(1024, int(q.get("h", ["512"])[0] or 512)))
                except ValueError:
                    h = 512
                seed = (q.get("seed", [""])[0] or "").strip()
                try:
                    seed_part = ("&seed=%d" % int(seed)) if seed else ""
                except ValueError:
                    seed_part = ""
                target = AI_IMAGE_UPSTREAM.format(
                    q=urllib.parse.quote(prompt, safe=""), w=w, h=h,
                    seed=seed_part)
                status, ctype, body = proxy_forward(target, "image/jpeg")
                return proxy_reply(self, status, ctype, body)
        except Exception as e:
            try:
                return proxy_reply(self, 500, "text/plain; charset=utf-8",
                                   ("proxy error: %s" % e).encode("utf-8", "replace"))
            except Exception:
                return
        return super().do_GET()


def main():
    port = 8000
    if len(sys.argv) > 1:
        try:
            port = int(sys.argv[1])
        except ValueError:
            pass
    server = ThreadingHTTPServer(("127.0.0.1", port), UTF8Handler)
    print("BoronTeX at http://localhost:%d/  (Ctrl+C to stop)" % port)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
