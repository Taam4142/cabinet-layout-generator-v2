"""Who gets in: the token and the access list (run with the service venv: python test_auth.py). What is asked before a
request is read: test_gate.py."""
from __future__ import annotations

import base64
import hmac
import json
import os
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import HTTPException

import auth

SECRET = "test-secret-123-test-secret-123-test"


def _token(sub: str = "user-1", aud: str = "authenticated", exp_delta: int = 3600) -> str:
    return jwt.encode(
        {"sub": sub, "aud": aud, "exp": int(time.time()) + exp_delta},
        SECRET, algorithm="HS256",
    )


# 1) no secret configured → endpoint is open (returns None)
os.environ.pop("SUPABASE_JWT_SECRET", None)
os.environ.pop("REQUIRE_AUTH", None)
assert auth.require_user(None) is None
assert auth.require_user("Bearer anything") is None
print("OK: open when no secret set")

# 1b) REQUIRE_AUTH set + secret missing → FAIL CLOSED (503, not open) — a dropped
# secret on redeploy must never silently open the service (RISK_REVIEW R3 M1)
os.environ["REQUIRE_AUTH"] = "1"
assert auth.require_auth_configured() is True
try:
    auth.require_user(None)
    raise AssertionError("expected 503 when REQUIRE_AUTH set and secret missing")
except HTTPException as e:
    assert e.status_code == 503, e.status_code
del os.environ["REQUIRE_AUTH"]
assert auth.require_user(None) is None  # back to open in dev
print("OK: REQUIRE_AUTH + no secret -> 503 (fail closed); open again when unset")

# 2) secret configured → enforce
os.environ["SUPABASE_JWT_SECRET"] = SECRET

assert auth.require_user(f"Bearer {_token()}") == "user-1"
print("OK: valid token -> sub")


def _expect_401(authorization):
    try:
        auth.require_user(authorization)
    except HTTPException as e:
        assert e.status_code == 401, e.status_code
        return
    raise AssertionError("expected 401")


_expect_401(None)                                  # missing header
_expect_401("Bearer not.a.jwt")                    # malformed
_expect_401(f"Bearer {_token(aud='other')}")       # wrong audience
_expect_401(f"Bearer {_token(exp_delta=-10)}")     # expired
for claims in ({"sub": "u", "aud": "authenticated"}, {"aud": "authenticated", "exp": int(time.time()) + 60}, {"sub": "u", "exp": int(time.time()) + 60}):
    _expect_401(f"Bearer {jwt.encode(claims, SECRET, algorithm='HS256')}")  # without an end, a person, an audience
_expect_401(f"Bearer {jwt.encode({'sub': 'u', 'aud': 'authenticated', 'exp': int(time.time()) + 60}, '', algorithm='none')}")
print("OK: 401 on missing / malformed / wrong-aud / expired / incomplete / unsigned")


def _detail(authorization) -> str:
    try:
        auth.require_user(authorization)
    except HTTPException as e:
        return e.detail
    raise AssertionError("expected 401")


# a token signed with the WRONG secret -> specific "signature mismatch" message
# (this is the most common real-world cause: SUPABASE_JWT_SECRET set to a wrong value)
_bad = jwt.encode(
    {"sub": "u", "aud": "authenticated", "exp": int(time.time()) + 3600},
    "a-different-secret-a-different-secret", algorithm="HS256",
)
assert "signature" in _detail(f"Bearer {_bad}").lower()
print("OK: wrong secret -> 'signature mismatch' (diagnosable)")


# 2b) the newer keys of Supabase: a pair, and the service reads the public half from the project
pair, stranger_pair = ec.generate_private_key(ec.SECP256R1()), ec.generate_private_key(ec.SECP256R1())
public = {**json.loads(jwt.algorithms.ECAlgorithm.to_jwk(pair.public_key())), "kid": "k1", "alg": "ES256", "use": "sig"}


class Keys(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        assert self.path == "/auth/v1/.well-known/jwks.json", self.path
        self.send_response(200)
        self.end_headers()
        self.wfile.write(json.dumps({"keys": [public]}).encode())

    def log_message(self, *_: object) -> None:
        pass


keys = HTTPServer(("127.0.0.1", 0), Keys)
threading.Thread(target=keys.serve_forever, daemon=True).start()
os.environ["SUPABASE_URL"] = f"http://127.0.0.1:{keys.server_port}"  # and no SUPABASE_SERVICE_KEY: the access list isn't asked
mine = {"sub": "user-2", "aud": "authenticated", "exp": int(time.time()) + 600}
assert auth.require_user("Bearer " + jwt.encode(mine, pair, algorithm="ES256", headers={"kid": "k1"})) == "user-2"
_expect_401("Bearer " + jwt.encode(mine, stranger_pair, algorithm="ES256", headers={"kid": "k1"}))  # signed by somebody else
_expect_401("Bearer " + jwt.encode(mine, stranger_pair, algorithm="ES256", headers={"kid": "k2"}))  # a key that isn't there
_expect_401("Bearer " + jwt.encode({**mine, "exp": 1}, pair, algorithm="ES256", headers={"kid": "k1"}))
head, body = (base64.urlsafe_b64encode(json.dumps(x).encode()).rstrip(b"=") for x in ({"alg": "HS256", "kid": "k1", "typ": "JWT"}, mine))
text = pair.public_key().public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo)  # what everybody can read is no secret
_expect_401("Bearer " + b".".join([head, body, base64.urlsafe_b64encode(hmac.new(text, head + b"." + body, "sha256").digest()).rstrip(b"=")]).decode())
keys.shutdown()
keys.server_close()
del os.environ["SUPABASE_URL"]
print("OK: the newer keys: only what this project has signed")


# 3) a valid token, but is its owner on the access list? A small stand-in for the database answers.
answers: dict[str, tuple[int, str]] = {}  # user id -> status, body
asked: list[str] = []


class Database(BaseHTTPRequestHandler):
    def do_POST(self) -> None:
        assert self.path == "/rest/v1/rpc/is_member" and self.headers["apikey"] == "service-key", self.path
        token = self.headers["Authorization"].removeprefix("Bearer ")  # asked as this person, not with the service key
        user = jwt.decode(token, SECRET, algorithms=["HS256"], audience="authenticated")["sub"]
        asked.append(user)
        self.rfile.read(int(self.headers["Content-Length"]))
        status, body = answers[user]
        self.send_response(status)
        self.end_headers()
        self.wfile.write(body.encode())

    def log_message(self, *_: object) -> None:
        pass


def _status(user: str) -> int:
    asked.clear()
    try:
        assert auth.require_user(f"Bearer {_token(user)}") == user
        return 200
    except HTTPException as e:
        assert "access list" in e.detail, e.detail
        return e.status_code


assert auth.access_list_answers() is None  # no database configured above: never asked
server = HTTPServer(("127.0.0.1", 0), Database)
threading.Thread(target=server.serve_forever, daemon=True).start()
os.environ["SUPABASE_URL"] = f"http://127.0.0.1:{server.server_port}/"
os.environ["SUPABASE_SERVICE_KEY"] = "service-key"

answers["anna"] = answers["ben"] = (200, "true")
assert (_status("anna"), asked) == (200, ["anna"])
assert (_status("anna"), asked) == (200, [])  # the next part of a bundle: the "yes" still counts
assert (_status("ben"), asked) == (200, ["ben"])  # … for this person only
answers["anna"] = (200, "false")
auth._YES_COUNTS_S = 0  # a minute later
assert _status("anna") == 403 and _status("ben") == 200
print("OK: taken off the access list -> 403")

auth._YES_COUNTS_S = 60
answers["new"] = (200, "false")
assert _status("new") == 403
answers["new"] = (200, "true")
assert (_status("new"), asked) == (200, ["new"])  # put on the list: in at once
assert auth.access_list_answers() is True
print("OK: a 'no' is asked again every time")

auth._YES_COUNTS_S = 0
for i, unclear in enumerate([(500, "false"), (401, '{"message":"Invalid API key"}'), (404, "{}"), (431, ""), (200, "<html>"), (200, "null"), (200, '"true"')]):
    answers[f"u{i}"] = answers["ben"] = unclear
    assert (_status(f"u{i}"), auth.access_list_answers()) == (503, False), unclear  # a token alone says nothing
    assert _status("ben") == 200, unclear  # … but he was on the list a moment ago
answers["ben"] = (200, "false")
assert _status("ben") == 403
answers["ben"] = (500, "")
assert _status("ben") == 503  # the "no" has ended his day
answers["ben"] = (200, "true")
assert _status("ben") == 200
server.shutdown()
server.server_close()
assert (_status("nobody-home"), _status("ben"), auth.access_list_answers()) == (503, 200, False)
auth._WITHOUT_ANSWER_S = 0  # a day later
assert _status("ben") == 503
print("OK: no clear answer -> only who was on the list in the last day, and /health says so")

# the question is a function of the database: without it nobody would get in
schema = (Path(__file__).parent.parent / "supabase" / "schema.sql").read_text(encoding="utf-8")
assert "function public.is_member()" in schema
print("OK: schema.sql has the function that is asked")

print("ALL AUTH ASSERTIONS PASSED")
