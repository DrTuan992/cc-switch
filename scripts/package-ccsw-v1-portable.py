"""Package the CI-verified CCSW Tuan V1 Windows executable (no installers, no user data)."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import zipfile

ROOT = Path(__file__).resolve().parents[1]
NAME = 'CCSW-Tuan-V1-1.0.0-Windows-x64-Portable'
EXPECTED_SHA256 = 'e19695b58a5896a8218d36d1c2395e58c6b422100423fa821c90dfda1322605d'
VERIFIED_COMMIT = '4af5398a8f7e18779bde44599881a690dc08b2ca'
CI_URL = 'https://github.com/DrTuan992/cc-switch/actions/runs/48050689139'
FILES = {'ccsw-tuan-v1.exe', 'portable.ini', 'HUONG-DAN.md', 'LICENSE', 'BUILD-INFO.txt'}


def sha256(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--exe', type=Path, default=ROOT / 'artifacts-ci/src-tauri/target/release/ccsw-tuan-v1.exe')
    parser.add_argument('--output', type=Path, default=ROOT / 'artifacts/portable')
    args = parser.parse_args()
    actual = sha256(args.exe)
    if actual != EXPECTED_SHA256:
        raise SystemExit(f'Executable differs from the verified CI artifact: {actual}')
    folder = args.output / NAME
    if folder.exists():
        raise SystemExit(f'Refusing to overwrite existing package directory: {folder}')
    folder.mkdir(parents=True)
    shutil.copy2(args.exe, folder / 'ccsw-tuan-v1.exe')
    (folder / 'portable.ini').write_text('# CCSW Tuan V1 portable build marker\nportable=true\narch=x64\n', encoding='utf-8')
    shutil.copy2(ROOT / 'docs/HUONG-DAN-SU-DUNG.md', folder / 'HUONG-DAN.md')
    shutil.copy2(ROOT / 'LICENSE', folder / 'LICENSE')
    shutil.copy2(ROOT / 'artifacts-ci/BUILD-INFO.txt', folder / 'BUILD-INFO.txt')
    archive = args.output / (NAME + '.zip')
    with zipfile.ZipFile(archive, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for file in sorted(folder.iterdir()):
            z.write(file, NAME + '/' + file.name)
    with zipfile.ZipFile(archive) as z:
        assert z.testzip() is None, 'Archive CRC verification failed'
        names = z.namelist()
        assert len(names) == 5 and {Path(f).name for f in names} == FILES, names
        assert hashlib.sha256(z.read(NAME + '/ccsw-tuan-v1.exe')).hexdigest() == EXPECTED_SHA256
    checksum = archive.with_suffix('.zip.sha256')
    checksum.write_text(sha256(archive) + '  ' + archive.name + '\n', encoding='ascii')
    print(json.dumps({'archive': str(archive), 'bytes': archive.stat().st_size,
                      'sha256': sha256(archive), 'files': sorted(names), 'crc': 'passed',
                      'exe_matches_verified_ci': True}, indent=2))


if __name__ == '__main__':
    main()
