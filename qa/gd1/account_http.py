"""Exercise account API against the disposable local GiftMate database. Print statuses only."""
import http.client
import json
import secrets
import time
import os

port = int(os.environ.get('GD1_HTTP_PORT', '27651'))
base = '/api/v1'
conn = http.client.HTTPConnection('127.0.0.1', port, timeout=15)
def request(method, path, expected, payload=None, access=None):
    headers = {'Content-Type': 'application/json'}
    if access:
        headers['Authorization'] = 'Bearer ' + access
    conn.request(method, base + path, None if payload is None else json.dumps(payload), headers)
    r = conn.getresponse()
    data = r.read()
    print(method, path, r.status)
    assert r.status == expected, (path, r.status, expected)
    return json.loads(data) if data else {}
password = secrets.token_urlsafe(20)
def register(suffix):
    return request('POST', '/auth/register', 201, {'fullName': 'QA '+suffix, 'email': f'qa-{time.time_ns()}-{suffix}@example.test', 'password': password})
a = register('A'); b = register('B')
assert isinstance(a['user']['id'], str) and int(a['user']['id']) > 2**53-1
assert a['user']['id'] != b['user']['id']
assert a['user']['displayName'] == 'QA A' and a['user']['planType']=='FREE'
aa = a['accessToken']
export = request('GET', '/users/me/export', 200, access=aa)
assert export['user']['id'] == a['user']['id'] and export['user']['canDeleteWithPassword']
assert not any(word in json.dumps(export).lower() for word in ('passwordhash','accesstoken','refreshtoken',password.lower()))
print('Account export keys', sorted(export))
rr = request('POST','/auth/refresh',200,{'refreshToken':a['refreshToken']})
assert rr['refreshToken'] != a['refreshToken']
request('POST','/auth/refresh',401,{'refreshToken':a['refreshToken']})
request('POST','/auth/logout',204,{'refreshToken':rr['refreshToken']},rr['accessToken'])
request('POST','/auth/refresh',401,{'refreshToken':rr['refreshToken']})
cred = request('POST','/auth/login',200,{'email':a['user']['email'],'password':password})
aa = cred['accessToken']
secret=secrets.token_hex(32)
wrong=request('DELETE','/users/me',401,{'password':'incorrect-fixture','deletionSecret':secret},aa)
assert wrong['code']=='WRONG_PASSWORD'
assert request('GET','/users/me',200,access=aa)['id']==a['user']['id']
assert not request('POST','/users/deletion-status',200,{'deletionSecret':secret})['deleted']
request('DELETE','/users/me',204,{'password':password,'deletionSecret':secret},aa)
assert request('POST','/users/deletion-status',200,{'deletionSecret':secret})['deleted']
assert request('GET','/users/me',200,access=b['accessToken'])['id']==b['user']['id']
print('Pass — 2 disposable accounts, refresh rotation, logout, export, wrong password, confirmed email deletion, B preserved.')
