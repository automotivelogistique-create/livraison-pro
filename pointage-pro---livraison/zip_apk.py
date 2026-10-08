import zipfile, os
src = r'C:\Users\soufien\Downloads\pointage-pro---livraison-20260817T161129Z-1-001\pointage-pro---livraison\android\app\build\outputs\apk\debug\app-debug.apk'
dst = r'C:\Users\soufien\Desktop\PointagePro-Livraison-CameraScan-debug.zip'
with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED) as zf:
    zf.write(src, 'app-debug.apk')
print(f'ZIP: {os.path.getsize(dst)/1024:.0f} KB')
