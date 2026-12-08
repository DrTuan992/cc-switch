"""Package the CI-verified Windows executable without installers or user data."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import zipfile

ROOT = Path(__file__).resolve().parents[1]
NAME = 'CC-Switch-4.0.50-Hermes-Fallback-1-Windows-x64-Portable'
EXPECTED_SHA256 = 'd117c62de30381839ffd0aa9dedb743cb82d42666cbf89ee1480264bd7bc60bb'
VERIFIED_COMMIT = '0bce121eb7a76854e0e99b5b203f08445a59bed9'
CI_URL = 'https://github.com/DrTuan992/cc-switch/actions/runs/47881026281'


def sha256(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--exe', type=Path, default=ROOT / 'artifacts/hermes-fallback-windows-x64/cc-switch.exe')
    parser.add_argument('--output', type=Path, default=ROOT / 'artifacts/portable')
    args = parser.parse_args()
    if sha256(args.exe) != EXPECTED_SHA256:
        raise SystemExit('Executable differs from the verified CI artifact; refusing to package.')
    folder = args.output / NAME
    if folder.exists():
        raise SystemExit(f'Refusing to overwrite existing package directory: {folder}')
    folder.mkdir(parents=True)
    shutil.copy2(args.exe, folder / 'cc-switch.exe')
    (folder / 'portable.ini').write_text('# CC Switch portable build marker\nportable=true\narch=x64\n', encoding='utf-8')
    shutil.copy2(ROOT / 'docs/hermes-portable-vi.md', folder / 'HUONG-DAN.md')
    shutil.copy2(ROOT / 'LICENSE', folder / 'LICENSE')
    (folder / 'BUILD-INFO.json').write_text(json.dumps({
        'upstream_version': '4.0.50', 'fork_revision': 'hermes-fallback-1',
        'source_commit': VERIFIED_COMMIT, 'ci_url': CI_URL,
        'exe_sha256': EXPECTED_SHA256, 'requires': ['Windows x64', 'Microsoft Edge WebView2 Runtime'],
        'configuration': 'Uses existing CC Switch user-data locations; portable.ini is the upstream no-installer marker.',
        'secrets_included': False,
    }, indent=2) + '\n', encoding='utf-8')
    archive = args.output / (NAME + '.zip')
    with zipfile.ZipFile(archive, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for file in sorted(folder.iterdir()):
            z.write(file, NAME + '/' + file.name)
    with zipfile.ZipFile(archive) as z:
        assert z.testzip() is None, 'Archive CRC verification failed'
        files = z.namelist()
        assert len(files) == 5 and all(Path(f).name in {'cc-switch.exe', 'portable.ini', 'HUONG-DAN.md', 'LICENSE', 'BUILD-INFO.json'} for f in files)
        assert hashlib.sha256(z.read(NAME + '/cc-switch.exe')).hexdigest() == EXPECTED_SHA256
    checksum = archive.with_suffix('.zip.sha256')
    checksum.write_text(sha256(archive) + '  ' + archive.name + '\n', encoding='ascii')
    print(json.dumps({'archive': str(archive), 'bytes': archive.stat().st_size, 'sha256': sha256(archive), 'files': files, 'crc': 'passed', 'binary_matches_verified_ci': True}, indent=2))


if __name__ == '__main__':
    main()
