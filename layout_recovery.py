"""Repair prior scan layouts concurrently, with one publisher and one IA rate limit."""
from hashlib import sha256
import json
import multiprocessing
from pathlib import Path
from tempfile import TemporaryDirectory
import time

import update_text as text
import word_layout


def prepare(out, layout, work):
    """Snapshot known scans before the foreground can add a new text part."""
    volumes = text.layout_manifest(layout)
    meta = json.loads((out/'text.json').read_text())
    local = json.loads(Path('local-ocr.json').read_text())
    now = int(time.time())
    path = layout/'retry.json'
    previous = json.loads(path.read_text()) if path.exists() else {}
    paused = {key: stamp for key, stamp in previous.items()
              if key not in volumes and now < stamp <= now + 7 * 86400}
    queue = text.layout_backlog(meta, local, volumes, now // 1200, paused=paused)
    word_layout.store(work, {})
    text.stage_backlog(work, queue, meta)
    return dict(queue), paused


def recover(work, pacing):
    failed = {}
    text.retry_layout(work, pacing, failed)
    (work/'deferred.json').write_text(json.dumps(failed))


def merge(layout, work, expected, paused):
    """Keep new text layouts. Import only complete, verified backfill files."""
    current = text.layout_manifest(layout)
    additions = {}
    for key, row in text.layout_manifest(work).items():
        if key in current:
            continue
        name, size, pages, count, _ = row
        if (key not in expected or expected[key] != pages or not count or
                not word_layout.KEY.fullmatch(name)):
            raise ValueError('Unexpected recovered edition')
        path = Path('positions')/name[:2]/(name+'.bin')
        # Multiple identifiers can name identical content. A prior row
        # may already have moved that blob to the publication folder.
        source = work/path if (work/path).exists() else layout/path
        data = source.read_bytes()
        if len(data) != size or sha256(data).hexdigest()[:24] != name:
            raise ValueError('Incomplete recovered file')
        (layout/path).parent.mkdir(parents=True, exist_ok=True)
        if not (layout/path).exists():
            (work/path).replace(layout/path)
        additions[key] = row
    if additions:
        current.update(additions)
        word_layout.store(layout, current)
    failures = work/'deferred.json'
    if failures.exists():
        paused.update(json.loads(failures.read_text()))
    if paused or (layout/'retry.json').exists():
        path = layout/'retry.json'
        tmp = path.with_suffix('.tmp')
        tmp.write_text(json.dumps({k: v for k, v in paused.items() if k not in current},
                                  sort_keys=True) + '\n')
        tmp.replace(path)
    print('Recovered prior editions:', len(additions), 'paused:', len(paused), flush=True)


def refresh_base(layout, previous, latest):
    """Accept only additive, non-conflicting layout updates from a concurrent publisher."""
    base = text.layout_manifest(previous)
    current = text.layout_manifest(layout)
    remote = text.layout_manifest(latest)
    for key, row in base.items():
        if remote.get(key) != row or current.get(key) != row:
            raise ValueError('Published layout changed')
    for key, row in remote.items():
        if key in current and current[key] != row:
            raise ValueError('Conflicting editions')
    current.update(remote)
    paused = {}
    for directory in (layout, latest):
        path = directory/'retry.json'
        if path.exists():
            for key, expiry in json.loads(path.read_text()).items():
                if key not in current:
                    paused[key] = max(expiry, paused.get(key, 0))
    word_layout.store(layout, current)
    (layout/'retry.json').write_text(json.dumps(paused, sort_keys=True) + '\n')


def run_parallel(out, data, libraries, layout):
    ctx = multiprocessing.get_context('spawn')
    pacing = ctx.Value('d', 0)
    with TemporaryDirectory(dir=layout) as folder:
        work = Path(folder)
        job = None
        capacity = work/'.unused.json'
        try:
            expected, paused = prepare(out, layout, work)
            if expected:
                worker = ctx.Process(target=recover, args=(work, pacing))
                worker.start()
                job = worker
            else:
                text.release_capacity(work, 0, text.LAYOUT_RETRY_BYTES)
        except Exception as error:
            capacity = None
            print('::warning::Backfill unavailable', type(error).__name__, flush=True)
        if job is None:
            return text.run(out, data, None, libraries, layout, pacing=pacing, capacity=capacity)

        # The subprocess cannot overwrite the main manifest. Even after an
        # interruption its last atomic checkpoint can be published safely.
        end = time.monotonic() + text.LAYOUT_RETRY_SECONDS + 75
        try:
            text.run(out, data, None, libraries, layout, pacing=pacing, capacity=capacity)
            job.join(max(0, end - time.monotonic()))
        finally:
            if job.is_alive():
                job.terminate()
                job.join(10)
                if job.is_alive():
                    job.kill()
                    job.join()
        if job.exitcode:
            print('::warning::Backfill interrupted. Checking completed files.', flush=True)
        try:
            merge(layout, work, expected, paused)
        except Exception as error:
            print('::warning::Could not merge prior layouts', type(error).__name__, flush=True)
