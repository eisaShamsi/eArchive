"""Publish an existing index commit, retrying only transient transport failures."""
import re
import subprocess
import sys
import time


BRANCHES = ('text-index', 'layout-index')
TRANSIENT = re.compile(
    r'\b(?:HTTP(?:/\d(?:\.\d)?)?\s+|returned error:\s*)(408|500|502|503|504)\b'
    r'|\b(?:connection reset by peer|connection timed out|operation timed out)\b', re.I)


def publish(branch):
    if branch not in BRANCHES:
        raise ValueError('Unexpected index branch')
    # A timeout may arrive after the server accepted the commit. Retrying
    # exactly the same fast-forward is idempotent. A competing commit, a
    # permission error or a branch rule must still stop publication.
    command = ['git', 'push', 'origin', 'HEAD:refs/heads/' + branch]
    for delay in (10, 30, None):
        result = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                text=True, errors='replace')
        if result.returncode == 0:
            return
        message = result.stdout
        error = TRANSIENT.search(message)
        rejected = re.search(r'\[(?:remote )?rejected\]|non-fast-forward|authentication failed',
                             message, re.I)
        if delay is None or not error or rejected:
            # Never echo transport diagnostics containing credentialed URLs.
            reason = rejected or error
            detail = reason[0] if reason else f'Git exited with code {result.returncode}'
            print(f'::error::{branch}: {detail}.', file=sys.stderr)
            raise subprocess.CalledProcessError(result.returncode, command)
        print(f'::warning::{branch}: {error[0]}. Retrying the same commit in {delay}s.', flush=True)
        time.sleep(delay)


if __name__ == '__main__':
    publish(sys.argv[1])
