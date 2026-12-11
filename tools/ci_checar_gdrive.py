"""CI: confere GDRIVE_CLIENT_SECRET no Google antes do build.
Refresh_token falso: par válido -> invalid_grant; secret errado -> invalid_client
(o app cairia na chave padrão do rclone, que vive estourando o limite)."""
import os, re, sys, urllib.parse, urllib.request
cid = re.search(r'CLIENT_ID = "([^"]+)"', open("Functions/gdrive_dumper.py", encoding="utf-8").read()).group(1)
d = urllib.parse.urlencode({"client_id": cid, "client_secret": os.environ["GDRIVE_CLIENT_SECRET"].strip(),
                            "refresh_token": "x", "grant_type": "refresh_token"}).encode()
try:
    urllib.request.urlopen("https://oauth2.googleapis.com/token", d, timeout=30); r = ""
except Exception as e:
    r = e.read().decode() if hasattr(e, "read") else str(e)
ok = "invalid_grant" in r
print("Credencial do Drive:", "OK" if ok else "RECUSADA " + r[:120])
sys.exit(0 if ok else 1)
