const http = require('http');

http.get('http://localhost:3025/api/events', function(res) {
    console.log('status:', res.statusCode);
    res.on('data', function(c) { process.stdout.write(c); });
}).on('error', function(e) { console.error('err:', e.message); });

setTimeout(function() { process.exit(0); }, 3000);