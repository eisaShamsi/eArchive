"""Report published pages and word positions separately from catalogue growth."""
import json
import os
from pathlib import Path


def volumes(folder):
    parts = json.loads((folder/'text.json').read_text())['parts']
    return {row[1]: row for part in parts for row in part['volumes']}


def summary(before, text, layout):
    old, current = volumes(before), volumes(text)
    fresh = current.keys() - old.keys()
    scans = {k for k in fresh if current[k][0] != 'frUS'}
    diplomatic = fresh - scans
    lines = [
        '## حصيلة فهرسة النصوص الكاملة',
        '',
        '| المواد المفهرسة نصيًا لأول مرة | المجموعات | الصفحات المصوّرة | الوثائق الدبلوماسية |',
        '| ---: | ---: | ---: | ---: |',
        f'| {len(fresh):,} | {len({current[k][0] for k in fresh}):,} | '
        f'{sum(current[k][4] for k in scans):,} | {sum(current[k][4] for k in diplomatic):,} |',
        '',
    ]
    if (before/'positions.json').exists() and (layout/'positions.json').exists():
        previous = json.loads((before/'positions.json').read_text())['volumes']
        now = json.loads((layout/'positions.json').read_text())['volumes']
        added = now.keys() - previous.keys()
        lines.extend(['| مواضع الكلمات المضافة | مواد | صفحات مؤشّرة | مواضع كلمات |',
                      '| --- | ---: | ---: | ---: |'])
        for label, keys in [('مع النصوص الجديدة', added & scans),
                            ('استكمال مواد سابقة', added - scans),
                            ('المجموع', added)]:
            pages = sum(b-a for k in keys for a, b in now[k][4])
            words = sum(now[k][3] for k in keys)
            lines.append(f'| {label} | {len(keys):,} | {pages:,} | {words:,} |')
    else:
        lines.append('تعذّر قياس الزيادة في مواضع الكلمات لهذه الدورة.')
    lines.extend(['', 'تُحتسب السجلات الجديدة عند أول نشر لمعرّفاتها فقط. '
                  'لا تزيد فهرسة الصفحات والمواضع [عدّاد المليون](https://earchive.ae/#indexing).'])
    return '\n'.join(lines) + '\n'


if __name__ == '__main__':
    result = summary(Path(os.environ['RUNNER_TEMP']), Path('text-data'), Path('layout-data'))
    with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as f:
        f.write(result)
