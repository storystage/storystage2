# A trial only: Splashdown with its caption-only lines spoken, so its film has sound.
import sys, zipfile, shutil
p = sys.argv[1]; z = zipfile.ZipFile(p); parts = [(i, z.read(i)) for i in z.infolist()]; z.close()
n = 0
with zipfile.ZipFile(p + '.new', 'w', zipfile.ZIP_DEFLATED) as out:
    for i, b in parts:
        if i.filename == 'program.json':
            a = b'"callee":{"kind":"story","name":"say"}'; n = b.count(a)
            b = b.replace(a, a.replace(b'say', b'speakLine'))
        out.writestr(i.filename, b)
assert n == 8, n
shutil.move(p + '.new', p); print(n, 'lines are spoken')
