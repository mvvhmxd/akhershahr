// Preloaded into every node process the tests start: exits when the test process goes away.
process.stdin.on('end', () => process.exit(0))
process.stdin.on('error', () => process.exit(0))
process.stdin.resume()
