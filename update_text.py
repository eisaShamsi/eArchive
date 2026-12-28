"""Index TEI documents and public OCR by page, retaining only token postings."""
import argparse
import gzip
import io
import json
import re
import subprocess
import time
from collections import Counter, defaultdict
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from dataclasses import dataclass
from hashlib import sha256
from itertools import zip_longest, chain, islice
from pathlib import Path
from threading import Event, Lock
from urllib.parse import quote
from xml.etree import ElementTree as ET
from update_catalogues import clean, fetch, pack, today, words
import word_layout
import hocr_layout
import ia_edition
from library_queue import iter_library, settle_library

SHARDS = 128
# One scheduled international batch, when Bombay has no pending volumes.
# Keep the per-run deadline even when public OCR files arrive quickly.
INTERNATIONAL_BATCH = (432, 2_100_000_000)
LAYOUT_RETRIES = 384
LAYOUT_RETRY_BYTES = 1_600_000_000
LAYOUT_RETRY_SECONDS = 840
LAYOUT_TAIL_MISSES = 8
IA_WORKERS = 4
XML_ID = '{http://www.w3.org/XML/1998/namespace}id'
TEI = '{http://www.tei-c.org/ns/1.0}'


def unpack(path):
    with gzip.open(path) as f:
        return json.load(f)


def documents(xml, diplomatic):
    if diplomatic:
        for node in ET.fromstring(xml).iter(TEI + 'div'):
            key = node.get(XML_ID, '')
            if node.get('type') != 'document' or not re.fullmatch(r'[\w.-]+', key):
                continue
            heading = node.find(TEI+'head')
            yield key, clean(' '.join(heading.itertext()))[:160] if heading is not None else '', ' '.join(node.itertext())
    else:
        n = 0
        for _, node in ET.iterparse(io.BytesIO(xml)):
            if node.tag == 'OBJECT':
                yield n, '', ' '.join(w.text or '' for w in node.iter('WORD'))
                n += 1
                node.clear()


class Deferred(Exception):
    """Not attempted within this window. Keep eligible for the next run."""


class DownloadWindow:
    """Rate-limit starts and share an XML allowance across in-flight downloads."""

    def __init__(self, deadline, cap, pacing=None):
        self.pacing = pacing
        self.select_issue = False
        self.editions = {}
        self.languages = {}
        self.deadline = deadline
        self.remaining = cap
        self.started = 0
        self.byte_misses = 0
        self.next_start = 0
        self.start_lock = Lock()
        self.byte_lock = Lock()
        self.stop = Event()

    def start(self):
        with self.start_lock:
            now = time.monotonic()
            if self.stop.is_set():
                raise Deferred('stopped')
            # A parallel backfill and new scans share one start/second.
            # Reserve one slot only, never hold a process lock during I/O.
            if self.pacing is None:
                start = max(now, self.next_start)
            else:
                lock = self.pacing.get_lock()
                if not lock.acquire(timeout=2):
                    raise Deferred('pacing')
                try:
                    start = max(now, self.pacing.value)
                    if start < self.deadline:
                        self.pacing.value = start + 1
                finally:
                    lock.release()
            if start >= self.deadline:
                raise Deferred('deadline')
            if start > now:
                time.sleep(start - now)
            now = time.monotonic()
            if self.stop.is_set() or now >= self.deadline:
                raise Deferred('stopped' if self.stop.is_set() else 'deadline')
            self.next_start = now + 1
            self.started += 1

    def reserve(self, size):
        # Reserve the declared size before issuing the second request. Never
        # treat a large item that only missed the cutoff as a failed volume.
        with self.byte_lock:
            if self.stop.is_set():
                raise Deferred('stopped')
            if time.monotonic() >= self.deadline:
                raise Deferred('deadline')
            if size > self.remaining:
                self.byte_misses += 1
                raise Deferred('bytes')
            self.byte_misses = 0
            self.remaining -= size


@dataclass(frozen=True)
class Issue:
    xml: bytes
    stem: str
    images: int

    def identity(self):
        return [self.stem, sha256(self.xml).hexdigest()]


def read_scan(url, window, **options):
    if window is None:
        return fetch(url, **options)
    # Keep in-flight transfers a short grace period, not another full set of
    # retries. A deadline cut-off must leave the item immediately eligible.
    remaining = max(0, window.deadline - time.monotonic())
    try:
        return fetch(url, transfer_timeout=min(95, remaining + 20), **options)
    except subprocess.TimeoutExpired as exc:
        if time.monotonic() >= window.deadline:
            raise Deferred('deadline') from exc
        raise


def download(key, diplomatic, *, window=None):
    if diplomatic:
        return fetch('https://raw.githubusercontent.com/HistoryAtState/frus/master/volumes/'+key+'.xml',binary=True)
    meta = json.loads(read_scan('https://archive.org/metadata/'+key, window))
    info = meta['metadata']
    if info.get('identifier', key) != key:
        raise ValueError('Mismatched IA item')
    def restricted(row):
        return any(str(row.get(flag, '')).lower().strip() not in ('', 'false', '0', 'no', 'none')
                   for flag in ('access-restricted-item', 'private', 'restricted', 'is_dark'))
    collections = info.get('collection', [])
    if isinstance(collections, str):
        collections = [collections]
    if (restricted(info) or restricted(meta)
            or {'inlibrary', 'printdisabled'}.intersection(collections or [])):
        return None
    # Never combine ambiguous exports or read private files, even when
    # another metadata row with the same path claims to be public.
    files = [f for f in meta['files'] if re.fullmatch(
        r'[^/\\\x00-\x1f\x7f]+_djvu\.xml', f.get('name', ''), re.I)]
    if not files:
        file = hocr_layout.select(meta)
        if file is None:
            return None
    elif len(files) > 1:
        # Existing page postings do not identify an issue. They require an
        # independent page-by-page check before adding a multi-file layout.
        if window is None or not (window.select_issue or key in window.editions):
            return None
        remaining = window.deadline - time.monotonic()
        if remaining <= 0:
            raise Deferred('deadline')
        try:
            file = ia_edition.select(meta, key, files, timeout=min(12, remaining))
        except OSError as exc:
            if time.monotonic() >= window.deadline:
                raise Deferred('deadline') from exc
            raise
        if file is None:
            return None
    else:
        if (restricted(files[0])
                or re.search("encrypted|restricted", files[0].get('format', ''), re.I)):
            return None
        file = files[0]
    size = int(file['size'])
    if not 0 < size <= 90_000_000:
        return None
    if window is not None:
        window.reserve(size)
    url = 'https://archive.org/download/'+key+'/'+quote(file['name'], safe='')
    xml = read_scan(url, window, binary=True)
    if len(xml) != size:
        raise ValueError('short OCR')
    if window is not None and window.select_issue:
        # The language belongs to the edition, not necessarily every page.
        # Use only public, completed downloads. Do not guess from a title.
        language = clean(info.get('language'))
        if (0 < len(language) <= 80 and not re.search(
                r'\b(?:unknown|und|mul|zxx|unspecified|none)\b', language, re.I)):
            window.languages[key] = language
    if len(files) > 1:
        return Issue(xml, file['name'][:-len('_djvu.xml')], ia_edition.page_count(meta, file))
    return xml if files else hocr_layout.convert(xml, meta)


def candidates(data):
    guides=json.loads((data/'guides.json').read_text())
    for title, _, year, key in unpack(data/'bombay.bin'):
        if key and key not in guides:
            yield 'bombay', key, title, year
    for source,key,year,title,*_ in unpack(Path('public/indices/globalDocs.bin')):
        if source=='frUS':
            yield source,key,title,year


def international(coverage=None, snapshot=None):
    # Interleave collections so one large library cannot stall the others.
    groups = defaultdict(list)
    config = json.loads(Path("collections.json").read_text())
    for source,key,title,_,year,*_ in unpack(snapshot or Path("public/indices/international.bin")):
        if source in config and (len(config[source]) < 4 or config[source][3] == "texts"):
            groups[source].append((source,key,title,year))
    # Give unrepresented collections a turn before the per-run cap is reached.
    coverage = coverage or Counter()
    ordered = sorted(groups, key=lambda source: coverage[source])
    for row in zip_longest(*(groups[key] for key in ordered)):
        yield from (item for item in row if item)


def press_rotation(queue, config, coverage, slots=18):
    """Reserve part of the international batch for underserved press archives.

    The input already interleaves titles within each country. Preserve that
    order, drawing one issue per country per round, with no duplicate jobs.
    """
    countries = Counter()
    sources = {}
    for source, entry in config.items():
        if len(entry) > 2 and entry[2] in ('newspaper', 'magazine'):
            sources[source] = entry[1]
            countries[entry[1]] += coverage[source]
    grouped = defaultdict(list)
    for row in queue:
        country = sources.get(row[0])
        if country and len(grouped[country]) < slots:
            grouped[country].append(row)
    order = sorted(grouped, key=countries.get)
    turns = zip_longest(*(grouped[c] for c in order))
    first = list(islice((row for turn in turns for row in turn if row), slots))
    if not first:
        return queue
    selected = {row[1] for row in first}
    others = iter(row for row in queue if row[1] not in selected)
    result = []
    for row in first:
        result.append(row)
        result.extend(islice(others, 2))
    result.extend(others)
    return result


def library_candidates(coverage=None, state=None):
    return iter_library(fetch, coverage, state)


def release_capacity(work, attempted, remaining):
    """Signal once, only after all recovery transfers and reservations finish."""
    path = work/'.unused.json'
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps([LAYOUT_RETRIES - attempted, remaining]))
    tmp.replace(path)


def pending_downloads(rows, cache, group, deadline, cap, pacing=None, *, editions=None,
                      window=None, capacity=None, prefetch=False):
    """Consume completed requests without waiting on a slow earlier volume.

    At most four public IA jobs (metadata followed by XML) are active, and
    one new item can start per second. A foreground scan can replace one
    completed job while the caller processes its XML. Never buffer a second
    batch of completed files or change the shared deadline and allowances.
    """
    width = IA_WORKERS if not cache and group in ('bombay', 'international', 'retry') else 1
    window = window or DownloadWindow(deadline, cap, pacing)
    window.select_issue = group in ('bombay', 'international')
    window.editions = editions or {}

    def retrieve(key):
        if cache:
            return (cache / (key + '.xml')).read_bytes()
        window.start()
        return download(key, group == 'frUS', window=window)

    todo = iter(rows)
    pending = {}
    shortest_first = False
    scheduled = 0
    granted = cap
    limit = INTERNATIONAL_BATCH[0] if capacity else float('inf')
    completed = None
    with ThreadPoolExecutor(max_workers=width) as pool:
        try:
            while True:
                # Fresh scans never wait for a slow recovery. A completed
                # recovery can donate only unused slots and unreserved bytes,
                # without resetting the shared start clock or the deadline.
                if capacity and capacity.is_file():
                    slots, extra = json.loads(capacity.read_text())
                    capacity = None
                    if 0 <= slots <= LAYOUT_RETRIES and 0 <= extra <= LAYOUT_RETRY_BYTES:
                        with window.byte_lock:
                            granted += extra
                            window.remaining += extra
                            if extra:
                                # A previous size miss may fit the larger allowance.
                                window.byte_misses = 0
                        limit += slots
                        print('Unused backfill capacity:', slots, 'items,', extra, 'bytes', flush=True)
                while (len(pending) < width and window.remaining > 0
                       and scheduled < limit and time.monotonic() < deadline):
                    # In the final 1% of the repair budget, try the shortest
                    # scans first. Stop probing metadata after repeated size
                    # misses, but let already scheduled jobs finish. A small
                    # file fitting the budget resets the streak.
                    if group == 'retry' and window.remaining * 100 <= cap:
                        if not shortest_first:
                            todo = iter(sorted(todo, key=lambda candidate: candidate[2]))
                            shortest_first = True
                        with window.byte_lock:
                            if window.byte_misses >= LAYOUT_TAIL_MISSES:
                                break
                    if (group == "international" and scheduled >= INTERNATIONAL_BATCH[0]
                            and window.byte_misses >= LAYOUT_TAIL_MISSES):
                        break
                    row = next(todo, None)
                    if row is None:
                        break
                    pending[pool.submit(retrieve, row[1])] = row
                    scheduled += 1
                if completed is not None:
                    yield completed
                    completed = None
                    continue
                if not pending:
                    if group == 'retry':
                        print('Backfill OCR bytes reserved:', cap - window.remaining, 'of', cap,
                              'consecutive size misses:', window.byte_misses, flush=True)
                    elif prefetch:
                        print('Fresh scans started:', window.started, 'of', scheduled,
                              'scheduled; OCR bytes reserved:', granted - window.remaining,
                              'of', granted, flush=True)
                    return
                ready, _ = wait(pending, return_when=FIRST_COMPLETED)
                # Pick the oldest *finished* item. Draining the entire ready
                # set first left downloaders idle during parsing and gzip.
                job = next(j for j in pending if j in ready)
                completed = (pending.pop(job), job)
                del ready, job
                if not prefetch or width == 1:
                    yield completed
                    completed = None
                # Otherwise refill the vacant slot before handing off this
                # one item. Even when the budget just closed it must be read.
        finally:
            window.stop.set()
            for job in pending:
                job.cancel()


def layout_manifest(folder):
    """Never start over when a sparse checkout fails or is incomplete."""
    doc = json.loads((folder/'positions.json').read_text())
    if doc.get("version") != 1 or not isinstance(doc.get("volumes"), dict):
        raise ValueError("Unsupported layout manifest")
    return doc["volumes"]


def layout_backlog(meta, local, volumes, slot, limit=LAYOUT_RETRIES, *, paused=()):
    """Interleave older public scans so long volumes cannot starve short issues."""
    seen, priority = set(), set()
    manifest = Path("public/indices/pilot/manifest.json")
    if manifest.exists():
        priority = {v['id'] for v in json.loads(manifest.read_text())['volumes']}
    config = json.loads(Path('collections.json').read_text())
    partners = Path('library_sources.json')
    if partners.exists():
        config.update(json.loads(partners.read_text()))
    pilot, bombay = [], []
    press, other = defaultdict(list), defaultdict(list)
    covered = Counter()
    for part in chain(meta["parts"], local["parts"]):
        for row in part["volumes"]:
            # Extra fields identify non-IA sources such as PDFs or diplomatic text.
            if len(row) != 5 or row[0] == 'frUS':
                continue
            source, key = row[:2]
            if key in seen or not word_layout.KEY.fullmatch(key):
                continue
            seen.add(key)
            entry = config.get(source, [])
            is_press = len(entry) > 2 and entry[2] in ('newspaper', 'magazine')
            # Press coverage is balanced by country across titles. Other
            # collections compete individually rather than by catalogue size.
            group = ('press', entry[1] or source) if is_press else ('source', source)
            if key in volumes:
                covered[group] += 1
                continue
            if key in paused:
                continue
            item = (key, row[4])
            if key in priority:
                pilot.append(item)
            elif source == 'bombay':
                bombay.append(item)
            elif is_press:
                press[group].append(item)
            else:
                other[group].append(item)

    def rotate(rows):
        start = slot % max(len(rows), 1)
        return rows[start:] + rows[:start]

    def interleave(groups):
        order = rotate(list(groups))
        if not order:
            return
        # Give the least represented group one early slot. Rotate the
        # others even if every download for that group has been failing.
        first = min(order, key=covered.__getitem__)
        order.remove(first)
        order.insert(0, first)
        for turn in zip_longest(*(rotate(groups[g]) for g in order)):
            yield from (item for item in turn if item)

    # These are opportunities, not quotas. An exhausted stream gives its
    # remaining turns to the other sources, and the global cap always applies.
    streams = (rotate(pilot), interleave(press), rotate(bombay), interleave(other))
    turns = zip_longest(*streams)
    return list(islice((item for turn in turns for item in turn if item), limit))


def save_layout(folder, volumes, key, xml, pages):
    if key in volumes:
        return
    try:
        volumes[key] = word_layout.save(folder, key, xml, pages)
    except Exception as err:
        print('::warning::Skipped layout', key, type(err).__name__, flush=True)


def stage_backlog(folder, queue, meta):
    # Keep the public volume row format unchanged. Pin the edition separately
    # so a later recovery cannot silently follow a changed default issue.
    editions = meta.get('issues', {})
    pinned = {key: editions[key] for key, _ in queue if key in editions}
    (folder/'.layout-issues.json').write_text(json.dumps(pinned))
    (folder/'.layout-queue.json').write_text(json.dumps(queue))


def retry_layout(folder, pacing=None, cooldown=None):
    """Optional, separate from text publication; never re-download this run's XML."""
    volumes = layout_manifest(folder)
    queue = json.loads((folder/'.layout-queue.json').read_text())
    pins = folder/'.layout-issues.json'
    editions = json.loads(pins.read_text()) if pins.exists() else {}
    deadline = time.monotonic() + LAYOUT_RETRY_SECONDS
    seen = set(volumes)
    rows = []
    for key, count in queue:
        if key not in seen and word_layout.KEY.fullmatch(key):
            seen.add(key)
            rows.append(('retry', key, count))
            if len(rows) >= LAYOUT_RETRIES:
                break
    recovered = attempted = 0
    deferred = Counter()
    window = DownloadWindow(deadline, LAYOUT_RETRY_BYTES, pacing)
    for (_, key, count), job in pending_downloads(
            rows, None, 'retry', deadline, LAYOUT_RETRY_BYTES, editions=editions, window=window):
        attempted += 1
        try:
            xml = job.result()
            if key in editions or isinstance(xml, Issue):
                if (not isinstance(xml, Issue) or xml.images != count
                        or xml.identity() != editions.get(key)):
                    raise ValueError('Changed issue')
                xml = xml.xml
            if xml:
                save_layout(folder, volumes, key, xml, count)
            if key not in volumes:
                if cooldown is not None:
                    cooldown[key] = int(time.time()) + 7 * 86400
            else:
                # Keep the last complete manifest usable even if the optional
                # step is interrupted while handling a very slow scan.
                word_layout.store(folder, volumes)
                recovered += 1
                print('Recovered layout', key, count, flush=True)
        except Deferred as err:
            deferred[str(err) or 'other'] += 1
            continue
        except Exception as err:
            if cooldown is not None:
                cooldown[key] = int(time.time()) + 6 * 3600
            print('::warning::Deferred layout', key, type(err).__name__, flush=True)
    if pacing is not None:
        release_capacity(folder, attempted, window.remaining)
    print('Backfilled layouts:', recovered, 'of', len(rows), 'candidates,',
          'not scheduled:', len(rows) - attempted, 'deferred:', dict(deferred), flush=True)


def write_part(out, meta, buckets, volumes, languages):
    name = 'part-' + str(len(meta['parts']))
    folder = out/name
    folder.mkdir(exist_ok=True)
    for i, bucket in enumerate(buckets):
        pack(folder/(str(i)+'.bin'), bucket)
    part = dict(name=name, volumes=volumes, updated=today(), shards=SHARDS)
    # Keep legacy five-field rows intact for readers and position accounting.
    labels = [languages.get(v[1], '') for v in volumes]
    if any(labels):
        part['languages'] = labels
    meta['parts'].append(part)


def run(out, data, cache=None, include_libraries=False, layout_dir=None, *, pacing=None, capacity=None):
    path=out/'text.json'
    meta=json.loads(path.read_text()) if path.exists() else {'parts':[], 'checked':{}}
    known={v[1] for part in meta['parts'] for v in part['volumes']}
    # The app already searches these packaged OCR postings.
    local = json.loads(Path('local-ocr.json').read_text())
    known.update(v[1] for part in local['parts'] for v in part['volumes'])
    now=int(time.time())
    layouts = None
    if layout_dir is not None:
        try:
            layouts = layout_manifest(layout_dir)
            # Snapshot old omissions before reading new XML. Do not stage this scratch file.
            if pacing is None:
                queue = [] if cache else layout_backlog(meta, local, layouts, now // 1200)
                stage_backlog(layout_dir, queue, meta)
        except Exception as err:
            print('::warning::Layout checkout or backfill unavailable', type(err).__name__)
    existing_layouts = len(layouts or {})
    queues=defaultdict(list)
    coverage = Counter(v[0] for part in meta['parts'] for v in part['volumes'])
    coverage.update(v[0] for p in local['parts'] for v in p['volumes'])
    cached_keys = {p.stem for p in cache.glob('*.xml')} if cache else None
    snapshot = data/'international-v2.bin'
    for source,key,title,year in chain(candidates(data), international(coverage, snapshot if snapshot.exists() else None)):
        if not re.fullmatch(r'[\w.-]+',key) or key in known: continue
        if cached_keys is not None and key not in cached_keys: continue
        if meta['checked'].get(key,0)>now-30*86400: continue
        known.add(key)
        group = source if source in ('frUS', 'bombay') else 'international'
        queues[group].append((source,key,title,year))
    # Preserve the smaller import and Bombay co-scheduling budgets. Scale
    # newspaper and library opportunities together in the online rotation.
    international_batch = (72, 350_000_000) if cache else INTERNATIONAL_BATCH
    if queues.get('bombay'):
        international_batch = (72, 350_000_000)
    if capacity and international_batch == INTERNATIONAL_BATCH:
        # Candidates are reservations. Unused library offsets are restored below.
        international_batch = (INTERNATIONAL_BATCH[0] + LAYOUT_RETRIES, INTERNATIONAL_BATCH[1])
    else:
        capacity = None
    share = international_batch[0] // 4
    if not cache and queues.get("international"):
        queues["international"] = press_rotation(
            queues["international"], json.loads(Path("collections.json").read_text()), coverage,
            slots=share)
    upcoming = []
    if not cache and include_libraries:
        # Leave three slots in four for the smaller collections in the rotation.
        wanted = max(share, international_batch[0] - len(queues.get("international", ())))
        for row in library_candidates(coverage, meta.setdefault("libraryQueue", {})):
            key = row[1]
            if not re.fullmatch(r"[\w.-]+",key) or key in known or meta["checked"].get(key,0)>now-30*86400:
                continue
            known.add(key)
            upcoming.append(row)
            if len(upcoming) == wanted:
                break
        if upcoming:
            queue = queues["international"]
            for i, row in enumerate(upcoming):
                queue.insert(4*i, row)
    budgets = {'bombay': (200, 950_000_000), 'frUS': (60, 350_000_000),
               'international': international_batch}
    failed=[]
    for group,queue in queues.items():
        errors = consecutive = 0
        started = time.monotonic()
        deadline = started + 900
        buckets=[defaultdict(list) for _ in range(SHARDS)]
        volumes=[]
        size=0
        limit, cap = budgets[group]
        window = DownloadWindow(deadline, cap, pacing if group != 'frUS' else None)
        total = part_bytes = 0
        sources = set()
        for (source,key,title,year), job in pending_downloads(
                queue[:limit], cache, group, deadline, cap, window=window,
                prefetch=group == 'international' and not cache,
                capacity=capacity if group == 'international' else None):
            if (cache or group == 'frUS') and size >= cap:
                break
            try:
                xml=job.result()
                consecutive=0
                if not xml:
                    meta['checked'][key]=now
                    continue
                issue = xml if isinstance(xml, Issue) else None
                if issue:
                    xml = issue.xml
                encoded = None
                if source == 'frUS':
                    pages = []
                    postings = defaultdict(list)
                    for loc, heading, text in documents(xml, True):
                        for term in words(text):
                            if len(term) <= 70:
                                postings[term].append(len(pages))
                        pages.append([loc, heading])
                    page_count = len(pages)
                else:
                    postings, page_count, encoded = word_layout.index(
                        xml, layout=layouts is not None and key not in layouts)
                    if issue:
                        if not issue.images or page_count != issue.images:
                            raise ValueError('Mismatched issue scan count')
                        title = issue.stem if issue.stem == title else issue.stem + ' · ' + title
                if not postings:
                    meta['checked'][key]=now
                    continue
                if source == 'frUS':
                    pack(out/(key+'.bin'), pages)
                for term,hits in postings.items():
                    buckets[sum(map(ord,term))%SHARDS][term].append([len(volumes),hits])
                if issue:
                    meta.setdefault('issues', {})[key] = issue.identity()
                volumes.append([source,key,title[:230],str(year)[:4],page_count])
                sources.add(source)
                total += 1
                size += len(xml)
                part_bytes += len(xml)
                if encoded is not None:
                    try:
                        layouts[key] = word_layout.save_encoded(layout_dir, key, encoded)
                    except Exception as err:
                        print('::warning::Skipped layout', key, type(err).__name__, flush=True)
                print(key, page_count, flush=True)
            except Deferred:
                continue
            except Exception as e:
                print('::warning::',key,str(e)[:160],flush=True)
                # A short network failure deserves an earlier second look.
                delay = 6 * 3600 if isinstance(e, (subprocess.SubprocessError, OSError)) else 86400
                meta['checked'][key] = now - 30 * 86400 + delay
                failed.append(key)
                errors += 1
                consecutive += 1
                if consecutive >= 6:
                    break
            # Bound posting memory and individual shard sizes even when all
            # of the recovery budget becomes available. Fail closed on I/O.
            if capacity and group == 'international' and (
                    len(volumes) >= INTERNATIONAL_BATCH[0] or part_bytes >= INTERNATIONAL_BATCH[1]):
                write_part(out, meta, buckets, volumes, window.languages)
                buckets = [defaultdict(list) for _ in range(SHARDS)]
                volumes, part_bytes = [], 0
        print(group, total, 'volumes,', size, 'bytes,', errors, 'errors,',
              len(sources), 'collections,',
              round(time.monotonic() - started, 1), 'seconds', flush=True)
        if volumes:
            write_part(out, meta, buckets, volumes, window.languages)
    if not cache and include_libraries:
        settle_library(meta.get("libraryQueue"), upcoming, meta['parts'], meta['checked'], now)
    path.write_text(json.dumps(meta,ensure_ascii=False,indent=1)+'\n')
    if failed: print('Deferred for retry:',len(failed))
    if layouts is not None and len(layouts) > existing_layouts:
        try:
            word_layout.store(layout_dir, layouts)
            print('New volume layouts:', len(layouts) - existing_layouts)
        except Exception as err:
            print('::warning::Layout manifest write failed', type(err).__name__)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    parser.add_argument("data", type=Path)
    parser.add_argument("cache", type=Path, nargs="?")
    parser.add_argument("--libraries", action="store_true")
    parser.add_argument("--layout-dir", type=Path)
    parser.add_argument("--parallel-backfill", action="store_true")
    args = parser.parse_args()
    if args.parallel_backfill and args.layout_dir and not args.cache:
        from layout_recovery import run_parallel
        run_parallel(args.out, args.data, args.libraries, args.layout_dir)
    else:
        run(args.out, args.data, args.cache, args.libraries, args.layout_dir)

    if args.libraries:
        # The full-text workflow also publishes *.bin. News has an independent
        # refresh interval and must never block a completed OCR batch.
        try:
            from update_community import refresh
            refresh(args.out)
        except Exception as error:
            print("::warning::Press refresh deferred", type(error).__name__)


if __name__ == '__main__':
    main()
