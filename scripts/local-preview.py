#!/usr/bin/env python3
"""Supervise the local Expo preview and API independently of an editor/chat."""
import argparse
import fcntl
import json
import os
from pathlib import Path
import signal
import socket
import subprocess
import sys
import time
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
STATE = ROOT / '.local-preview'
PID = STATE / 'supervisor.pid'
STATUS = STATE / 'status.json'
STOP = STATE / 'stop'
API_PORT = 8026
WEB_PORT = 8108


def lan_ip():
    # Route lookup only; no packet or credential is sent.
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        try:
            sock.connect(('1.1.1.1', 80))
            return sock.getsockname()[0]
        except OSError:
            return '127.0.0.1'


def healthy(port, path='/'):
    try:
        with urllib.request.urlopen(f'http://127.0.0.1:{port}{path}', timeout=3) as response:
            return response.status == 200
    except (OSError, ValueError):
        return False


def running_pid():
    # A file lock avoids stale PID files and works across process namespaces.
    with (STATE / 'lock').open('a') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return None
        except BlockingIOError:
            try:
                return int(PID.read_text())
            except (OSError, ValueError):
                return None


def terminate(process):
    if process.poll() is None:
        try:
            os.killpg(process.pid, signal.SIGTERM)
        except ProcessLookupError:
            return
        try:
            process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            os.killpg(process.pid, signal.SIGKILL)
            process.wait()


def supervise():
    STATE.mkdir(mode=0o700, exist_ok=True)
    lock = (STATE / 'lock').open('w')
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        return
    STOP.unlink(missing_ok=True)
    PID.write_text(str(os.getpid()))
    stopping = False

    def stop(*_):
        nonlocal stopping
        stopping = True

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    children = {}
    current_ip = None
    try:
        while not stopping and not STOP.exists():
            ip = lan_ip()
            if current_ip != ip:
                for child in children.values():
                    terminate(child['process'])
                children.clear()
                current_ip = ip
            origins = ','.join(f'http://{host}:{port}' for host in
                               ('localhost', '127.0.0.1', ip)
                               for port in (8081, 8082, 8106, 8107, WEB_PORT))
            specs = {
                'api': (ROOT / 'backend', [str(ROOT / 'backend/.venv/bin/python'), '-m',
                        'uvicorn', 'app.main:app', '--host', '0.0.0.0', '--port', str(API_PORT)],
                        {'CORS_ALLOWED_ORIGINS': origins}, API_PORT, '/health'),
                'web': (ROOT / 'mobile', ['/usr/bin/node', 'node_modules/expo/bin/cli',
                        'start', '--offline', '--port', str(WEB_PORT)],
                        {'EXPO_PUBLIC_API_URL': f'http://{ip}:{API_PORT}', 'CI': '1'}, WEB_PORT, '/'),
            }
            for name, (cwd, command, extra_env, port, path) in specs.items():
                child = children.get(name)
                if child and child['process'].poll() is None:
                    if time.monotonic() - child['started'] > 120:
                        child['failures'] = 0 if healthy(port, path) else child['failures'] + 1
                        if child['failures'] >= 3:
                            terminate(child['process'])
                    if child['process'].poll() is None:
                        continue
                with (STATE / f'{name}.log').open('a') as output:
                    process = subprocess.Popen(command, cwd=cwd, env={**os.environ, **extra_env},
                                               stdin=subprocess.DEVNULL, stdout=output,
                                               stderr=subprocess.STDOUT, start_new_session=True)
                children[name] = {'process': process, 'started': time.monotonic(), 'failures': 0}
            snapshot = {'supervisor_pid': os.getpid(), 'lan_ip': ip,
                        'web_url': f'http://localhost:{WEB_PORT}',
                        'phone_url': f'http://{ip}:{WEB_PORT}',
                        'services': {name: {'pid': child['process'].pid,
                                           'healthy': healthy(specs[name][3], specs[name][4])}
                                     for name, child in children.items()}}
            temporary = STATUS.with_suffix('.tmp')
            temporary.write_text(json.dumps(snapshot, indent=2))
            temporary.replace(STATUS)
            for _ in range(10):
                if stopping or STOP.exists():
                    break
                time.sleep(1)
    finally:
        for child in children.values():
            terminate(child['process'])
        PID.unlink(missing_ok=True)
        STATUS.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=('start', 'stop', 'status', 'run', 'install-autostart'))
    args = parser.parse_args()
    STATE.mkdir(mode=0o700, exist_ok=True)
    if args.command == 'run':
        supervise()
    elif args.command == 'start':
        if not (ROOT / 'backend/.venv/bin/python').exists():
            sys.exit('Create backend/.venv and install backend/requirements.txt first.')
        if not running_pid():
            with (STATE / 'supervisor.log').open('a') as output:
                subprocess.Popen([sys.executable, str(Path(__file__).resolve()), 'run'],
                                 stdin=subprocess.DEVNULL, stdout=output, stderr=subprocess.STDOUT,
                                 start_new_session=True)
        print(f'Preview starting: http://localhost:{WEB_PORT}')
    elif args.command == 'stop':
        pid = running_pid()
        if pid:
            STOP.touch()
        print('Preview stop requested.')
    elif args.command == 'status':
        print(STATUS.read_text() if running_pid() and STATUS.exists() else 'Preview is stopped.')
    else:
        target = Path.home() / '.config/autostart/accesslyn-preview.desktop'
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text('[Desktop Entry]\nType=Application\nName=Accesslyn local preview\n'
                          f'Exec=/usr/bin/python3 "{Path(__file__).resolve()}" start\n'
                          'Terminal=false\nX-GNOME-Autostart-enabled=true\n')
        print('Local preview will start when you sign in to the desktop.')


if __name__ == '__main__':
    main()
