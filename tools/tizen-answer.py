#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Runs a Tizen CLI command in a pseudo-terminal and answers its password questions.

Without a desktop keyring (containers, CI) the Tizen CLI cannot read the passwords it saved and asks
for them on a terminal. Used by tools/container-install.sh.
Usage: tizen-answer.py AUTHOR_PASSWORD -- tizen package ...
"""
import os, pty, re, sys, select

author = sys.argv[1]
cmd = sys.argv[sys.argv.index('--') + 1:]
ANSWERS = [
    (re.compile(rb'author password\s*:\s*$', re.I), author),
    (re.compile(rb'distributor password\s*:\s*$', re.I), 'tizenpkcs12passfordsigner'),  # public password of Tizen's distributor certificate
    (re.compile(rb'\(N\)\s*\?\s*$', re.I), 'N'),  # "Save ... password?" -> no
]

pid, fd = pty.fork()
if pid == 0:
    os.execvp(cmd[0], cmd)
buf = b''
while True:
    try:
        r, _, _ = select.select([fd], [], [], 120)
        if not r:
            break
        data = os.read(fd, 4096)
    except OSError:
        break
    if not data:
        break
    sys.stdout.buffer.write(data); sys.stdout.flush()
    buf = (buf + data)[-400:]
    for rx, answer in ANSWERS:
        if rx.search(buf):
            os.write(fd, (answer + '\n').encode())
            buf = b''
            break
_, status = os.waitpid(pid, 0)
sys.exit(os.waitstatus_to_exitcode(status) if hasattr(os, 'waitstatus_to_exitcode') else (status >> 8))
