import zipfile, os
src = r'C:\Users\soufien\Downloads\pointage-pro---livraison-20260817T161129Z-1-001\pointage-pro---livraison\android\app\build\outputs\apk\debug\app-debug.apk'
dst = r'C:\Users\soufien\Desktop\PointagePro-Livraison-SyncServer-debug.zip'
with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED) as z:
    z.write(src, 'app-debug.apk')
print('ZIP APK:', os.path.getsize(dst)//1024, 'KB at', dst)
