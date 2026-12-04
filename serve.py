"""Serves this folder on http://localhost:8000 with the headers the game needs.

usage: python serve.py [port]
"""

import http.server
import os
import sys


class Handler(http.server.SimpleHTTPRequestHandler):
	extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
		'.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm'}

	def end_headers(self):
		self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
		self.send_header('Cross-Origin-Embedder-Policy', 'require-corp')
		super().end_headers()


def main():
	port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
	os.chdir(os.path.dirname(os.path.abspath(__file__)))
	server = http.server.ThreadingHTTPServer(('127.0.0.1', port), Handler)
	print('NFL Challenge at http://localhost:%d (Ctrl+C to stop)' % port)
	try:
		server.serve_forever()
	except KeyboardInterrupt:
		pass


if __name__ == '__main__':
	main()
