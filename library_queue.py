"""Persistent, bounded traversal of the append-only IA holdings index."""
import gzip
import json
import re
from collections import defaultdict
from itertools import zip_longest
from pathlib import Path

ROOT = "https://raw.githubusercontent.com/eisaShamsi/eArchive/library-index/"
BLOCK = 5000  # Must match the row shards in update_libraries.py.
SOURCES_PER_BATCH = 4


def _turn(cursors, key, length, *, peek=False):
    """Finish each finite round before admitting newly appended shards.

    Recomputing a modulus from the current time can skip entire libraries or
    pages when the source count, part count and schedule share factors.
    """
    pos, size = cursors.get(key, (0, length))
    if not 0 <= pos < size <= length:
        pos, size = 0, length
    if peek:
        return pos
    if pos + 1 == size:
        cursors.pop(key, None)
    else:
        cursors[key] = [pos + 1, size]
    return pos


def _blocks(parts, sources):
    result = defaultdict(list)
    totals = defaultdict(int)
    for part in parts:
        source, name, count = part['source'], part['name'], part['count']
        if (source not in sources or not re.fullmatch(r'set-\d+', name)
                or type(count) is not int or not 0 < count <= 1_000_000):
            continue
        totals[source] += count
        for offset in range(0, count, BLOCK):
            result[source].append((f"{name}/r{offset // BLOCK}", min(BLOCK, count - offset)))
    return result, totals


def _select(blocks, totals, sources, coverage, state):
    keys = list(blocks)
    rotation = state.setdefault('rotation', {})
    press = [key for key in keys if sources[key][2:3] in (['newspaper'], ['magazine'])]
    start = _turn(rotation, 'all', len(keys))
    keys = keys[start:] + keys[:start]
    # Always reserve one fair turn. Use relative coverage for a second turn
    # so a tiny partner with zero open volumes cannot monopolise it.
    thin = min(keys, key=lambda k: (coverage.get(k, 0) + 1) / (totals[k] + 1))
    priority = [keys[0], thin]
    if press:
        priority.append(press[_turn(rotation, 'press', len(press))])
    # Give additional turns in proportion to each partner's row blocks. The
    # always-rotating slot above still protects very small and new catalogues.
    visits = state.setdefault('visits', {})
    # Try one newly published catalogue before assigning extra weighted
    # slots. Keep the general, low-coverage and periodical turns above.
    # Parts are append-only, so the newest first appearances come last.
    unseen = next((k for k in reversed(blocks) if k not in visits), None)
    if unseen is not None:
        priority.append(unseen)
    weighted = sorted(keys, key=lambda k: visits.get(k, 0) / len(blocks[k]))
    return list(dict.fromkeys(priority + weighted))[:SOURCES_PER_BATCH]


class _Row(tuple):
    """A normal four-column input row with a transient reservation for rollback."""
    def __new__(cls, source, raw, block, index):
        item, title, _, year, _ = raw
        row = super().__new__(cls, (source, item, title, year))
        row.block, row.index = block, index
        return row


def iter_library(fetch, coverage=None, state=None):
    """Interleave rows from independent per-source block and row cursors.

    Callers can skip already known or recently checked rows during iteration.
    Only consumed rows advance. Queue metadata contains no queries or titles.
    """
    if state is None:
        state = {}
    try:
        sources = json.loads(Path('library_sources.json').read_text())
        parts = json.loads(fetch(ROOT+'libraries.json'))['parts']
        blocks, totals = _blocks(parts, sources)
    except Exception as exc:
        print("::warning::Library candidates unavailable:", str(exc)[:120])
        return
    if not blocks:
        return
    cursors = state.setdefault('blocks', {})
    offsets = state.setdefault('offsets', {})
    def visit(key):
        _turn(cursors, key, len(blocks[key]))
        visits = state['visits']
        visits[key] = visits.get(key, 0) + 1

    batches = []
    for key in _select(blocks, totals, sources, coverage or {}, state):
        # A temporarily missing row file must not block the following files.
        block, length = blocks[key][_turn(cursors, key, len(blocks[key]), peek=True)]
        try:
            data = fetch(ROOT + block + '.bin', binary=True)
            rows = json.loads(gzip.decompress(data))
            if not isinstance(rows, list) or len(rows) != length or any(
                    not isinstance(r, list) or len(r) != 5 or
                    not isinstance(r[0], str) or not isinstance(r[1], str) for r in rows):
                raise ValueError("Unexpected row block")
        except Exception as exc:
            visit(key)
            print("::warning::Library block unavailable:", key, str(exc)[:120])
            continue
        start = offsets.get(block, 0)
        if not 0 <= start < length:
            start = 0
        batches.append((key, block, rows, start))
    # Advance *before* yielding, one row at a time. A consumer that stops in
    # the middle of a round must not skip any of the other sources' rows.
    for indices in zip_longest(*(range(start, len(rows)) for _, _, rows, start in batches)):
        for (key, block, rows, start), index in zip(batches, indices):
            if index is None:
                continue
            if index == start:
                visit(key)
            if index + 1 == len(rows):
                offsets.pop(block, None)
            else:
                offsets[block] = index + 1
            yield _Row(key, rows[index], block, index)


def settle_library(state, upcoming, parts, checked, now):
    """Resume at the first unprocessed reservation in each selected block.

    Reserving a row does not imply that it reached the downloader. A byte or
    time limit can leave any subset pending, including out-of-order requests.
    The normal known/checked filters skip later rows already completed.
    """
    if not state or not upcoming:
        return
    pending = {r[1] for r in upcoming if isinstance(r, _Row)
               and (r[1] not in checked or checked[r[1]] <= now - 30 * 86400)}
    if not pending:
        return
    for part in reversed(parts):
        pending.difference_update(v[1] for v in part['volumes'])
        if not pending:
            return
    for row in reversed(upcoming):
        if isinstance(row, _Row) and row[1] in pending:
            state['offsets'][row.block] = row.index
