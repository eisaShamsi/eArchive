"""Build local, page-level latent semantic vectors from the pilot postings.

Run offline with numpy, scipy and scikit-learn. No search logs, remote API or
additional document downloads. The postings are binary (one term per page).
"""
import argparse
from array import array
from base64 import b64encode
import gzip
from itertools import accumulate
import json
from pathlib import Path

import numpy as np
from scipy.sparse import csr_matrix
from sklearn.preprocessing import normalize
from sklearn.utils.extmath import randomized_svd

ROOT = Path(__file__).parent / "public/indices"
PILOT = ROOT / "pilot"
OUT = ROOT / "semantic"
DIM = 80
SHARDS = 128
BLOCK = 4096


def train(info):
    indices, pointers, words = array('i'), [0], []
    size = info["pages"]
    for i in range(info['shards']):
        with gzip.open(PILOT / f"{i}.bin") as f:
            for word, deltas in json.load(f).items():
                if (len(word) >= 2 and word.isalpha()
                        and 10 <= len(deltas) <= size * .32):
                    words.append(word)
                    indices.extend(accumulate(deltas))
                    pointers.append(len(indices))
    print("terms, postings", len(words), len(indices), flush=True)
    matrix = csr_matrix((np.ones(len(indices), 'f'), np.asarray(indices),
                         np.int32(pointers)), shape=(len(words), size))
    idf = np.log((1. + size) / (1. + np.diff(matrix.indptr))).astype('f')
    matrix.data *= np.repeat(idf, np.diff(matrix.indptr))
    rows = normalize(matrix.T.tocsr(), copy=False)
    del matrix, indices
    u, sigma, vt = randomized_svd(rows, n_components=DIM, n_iter=4,
                                  transpose=False, random_state=41)
    print("singular values", sigma[[0, -1]], flush=True)
    # The dot product U Sigma V^T approximates the normalized TF-IDF
    # matrix. Split Sigma symmetrically between documents and terms.
    return dict(version=info['version'], words=np.asarray(words), idf=idf,
                pages=normalize(u * np.sqrt(sigma)), terms=normalize(vt.T * np.sqrt(sigma)))


def build():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, help="optional local training cache outside public/")
    args = parser.parse_args()
    info = json.loads((PILOT / 'manifest.json').read_text())
    if args.cache and args.cache.exists():
        model = dict(np.load(args.cache, allow_pickle=False))
    else:
        model = train(info)
        if args.cache:
            np.savez(args.cache, **model)
    if str(model['version']) != info['version'] or model['pages'].shape != (info['pages'], DIM):
        raise ValueError('Training data mismatch')
    export(info, model)


def fold(text):
    import unicodedata
    return ''.join(c for c in unicodedata.normalize('NFKD', text.lower())
                   if not unicodedata.category(c).startswith('M') and c != 'ـ').replace('ى', 'ي')


def bucket(word):
    n = 0
    for c in word:
        n = (n * 31 + ord(c)) % SHARDS
    return n


def pack(vec):
    return b64encode(np.rint(127 * vec).astype('i1').tobytes()).decode('ascii')


def export(info, model):
    OUT.mkdir(exist_ok=True)
    def save(name, data):
        obj = dict(version=info['version'], dim=DIM, **data)
        raw = json.dumps(obj, ensure_ascii=False, separators=(',', ':')).encode()
        (OUT / f'{name}.bin').write_bytes(gzip.compress(raw, compresslevel=6, mtime=0))

    pages = model['pages']
    for i in range(0, len(pages), BLOCK):
        save(f"p{i//BLOCK}", dict(vectors=pack(pages[i:i+BLOCK])))
    groups = [{} for _ in range(SHARDS)]
    for word, vector, weight in zip(model['words'], model['terms'], model['idf']):
        groups[bucket(word)][word] = [round(float(weight), 2), pack(vector)]
    for i, group in enumerate(groups):
        save(f"t{i}", dict(terms=group))

    # Estimate intent affinity from all latent factors. Keep observed cues
    # separate so the interface never presents a prediction as an OCR word.
    concepts = json.loads(Path(__file__).with_name("semantic-concepts.json").read_text())
    postings = {}
    cues = {key: list(dict.fromkeys(fold(w) for w in terms.split()))
            for key, (_, terms) in concepts.items()}
    wanted = set().union(*cues.values())
    for i in range(info['shards']):
        with gzip.open(PILOT / f"{i}.bin") as f:
            for word, deltas in json.load(f).items():
                if word in wanted:
                    postings[word] = list(accumulate(deltas))
    labels = np.zeros((len(pages), len(cues)), 'f')
    evidence = {}
    for j, (key, names) in enumerate(cues.items()):
        seen = {}
        for word in names:
            for p in postings.get(word, []):
                labels[p, j] += 1
                if len(seen.setdefault(p, [])) < 4:
                    seen[p].append(word)
        evidence[key] = seen
    y = np.log1p(labels)
    centered = pages - pages.mean(axis=0)
    coefs = np.linalg.solve(centered.T @ centered + 10 * np.eye(DIM),
                            centered.T @ (y - y.mean(axis=0)))
    pred = centered @ coefs
    pred /= np.maximum(1e-6, np.percentile(pred, 98, axis=0))
    for j, key in enumerate(cues):
        save(key, dict(scores=pack(np.clip(pred[:, j], -1, 1)), cues=evidence[key]))
    print(f"{len(model['words']):,} terms, {len(pages):,} pages, {len(cues)} intent profiles")


if __name__ == "__main__":
    build()
