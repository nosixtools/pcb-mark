"""Loopback-only annotation UI, no cloud services or external assets."""
import argparse
import base64
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import threading
import webbrowser
import cv2
import numpy as np
from .service import DetectionService
service=DetectionService()

MAX_BODY=36*1024*1024

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def reply(self,code,data,kind='application/json'):
        raw=json.dumps(data,ensure_ascii=False).encode() if kind=='application/json' else data
        self.send_response(code)
        self.send_header('Content-Type',kind)
        self.send_header('Content-Length',str(len(raw)))
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.end_headers()
        self.wfile.write(raw)

    def allowed(self):
        host=self.headers.get('Host','')
        return host in (f'127.0.0.1:{self.server.server_port}', f'localhost:{self.server.server_port}') and self.headers.get('Origin',f'http://{host}')==f'http://{host}'

    def do_GET(self):
        if not self.allowed():
            return self.reply(403,{'error':'Local requests only'})
        if self.path not in ('/','/app.js','/style.css','/navigation.js','/bvr3.js','/project-format.js','/vendor/fflate.js','/capture.js','/library.js'):
            return self.reply(404,{'error':'Not found'})
        filename={'/':'index.html','/app.js':'app.js','/style.css':'style.css','/navigation.js':'navigation.js','/bvr3.js':'bvr3.js','/project-format.js':'project-format.js','/vendor/fflate.js':'vendor/fflate.js','/library.js':'library.js','/capture.js':'capture.js'}[self.path]
        mime={'/':'text/html; charset=utf-8','/app.js':'text/javascript; charset=utf-8','/style.css':'text/css; charset=utf-8','/navigation.js':'text/javascript; charset=utf-8','/bvr3.js':'text/javascript; charset=utf-8','/project-format.js':'text/javascript; charset=utf-8','/vendor/fflate.js':'text/javascript; charset=utf-8','/library.js':'text/javascript; charset=utf-8','/capture.js':'text/javascript; charset=utf-8'}[self.path]
        self.reply(200,(Path(__file__).parent/'web'/filename).read_bytes(),mime)

    def do_POST(self):
        if not self.allowed():
            return self.reply(403,{'error':'Local requests only'})
        if self.path!='/detect':
            return self.reply(404,{'error':'Not found'})
        try:
            length=int(self.headers.get('Content-Length',0))
            if not 0<length<=MAX_BODY:
                raise ValueError('Image request exceeds 36 MB')
            body=json.loads(self.rfile.read(length))
            result=service.process(body)
            self.reply(200,result)
        except (ValueError,TypeError,KeyError,IndexError,cv2.error) as error:
            self.reply(400,{'error':str(error)})


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port',type=int,default=8765)
    parser.add_argument('--no-browser',action='store_true')
    args=parser.parse_args()
    server=ThreadingHTTPServer(('127.0.0.1',args.port),Handler)
    print(f'PCB 标点工具 http://127.0.0.1:{server.server_port}',flush=True)
    if not args.no_browser:
        threading.Timer(.4,lambda:webbrowser.open(f'http://127.0.0.1:{server.server_port}')).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()

if __name__=='__main__':
    main()
