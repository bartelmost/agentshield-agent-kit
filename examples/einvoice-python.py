import json, urllib.request
# Unpaid call. A 402 is the x402 challenge, not a result. Pay with the official x402 client, then call again.
xml = open("invoice.xml", "rb").read()
req = urllib.request.Request(
    "https://agentshield.live/einvoice-check",
    data=xml,
    headers={"Content-Type": "application/xml"},
    method="POST",
)
try:
    print(urllib.request.urlopen(req).read())
except urllib.error.HTTPError as e:
    print(e.code, e.headers.get("Payment-Required") is not None)
