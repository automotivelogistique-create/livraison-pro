import zipfile, os, shutil
src = r'C:\Users\soufien\Downloads\pointage-pro---livraison-20260817T161129Z-1-001\pointage-pro---livraison\android\app\build\outputs\apk\debug\app-debug.apk'
dst = r'C:\Users\soufien\Desktop\PointagePro-Livraison-CameraScan2-debug.zip'
os.makedirs(os.path.dirname(dst), exist_ok=True)
if os.path.exists(dst):
    os.remove(dst)
with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED) as zf:
    zf.write(src, 'app-debug.apk')
print('ZIP:', os.path.getsize(dst)//1024, 'KB at', dst)
print('EXISTS:', os.path.exists(dst))
