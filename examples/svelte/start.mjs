// Default to loopback for local evaluation. Deployments can set HOST explicitly.
process.env.HOST ??= '127.0.0.1';
await import('./build/index.js');
