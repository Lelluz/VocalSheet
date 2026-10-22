"""Manutenzione offline: firma byte esatti con una chiave esterna al repository.

Non scarica file né crea chiavi. La chiave pubblica corrispondente deve essere
revisionata e inclusa in catalog.py; non fidarsi di una chiave dentro il manifest.
"""

import argparse
import base64
from pathlib import Path

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

parser = argparse.ArgumentParser()
parser.add_argument('catalog', type=Path)
parser.add_argument('private_key', type=Path)
parser.add_argument('signature', type=Path)
args = parser.parse_args()
key = Ed25519PrivateKey.from_private_bytes(args.private_key.read_bytes())
with args.signature.open('xb') as output:
    output.write(base64.b64encode(key.sign(args.catalog.read_bytes())))
