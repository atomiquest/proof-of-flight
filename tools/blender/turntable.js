#!/usr/bin/env node
/*
 * Turntable check sheet for a glTF asset, rendered with Three.js r128 in headless Chromium.
 *
 *   node tools/blender/turntable.js <model.gltf> <out.png> [options]
 *
 *   --size <px>        cell size, sheet is 2x2 cells (default 512 -> 1024x1024 png)
 *   --no-shadow        no key-light shadow / floor shadow catcher
 *   --no-helpers       no grid, axes, origin gizmo or front arrow
 *   --exposure <x>     tone mapping exposure (default 1.0)
 *   --tonemap <t>      aces (default) | none
 *   --json <file>      also write the stats JSON to a file
 *   --timeout <s>      give up after this many seconds (default 90)
 *
 * Serves /home/user/repo-game (the repo containing this file) with python3 -m http.server
 * on a free port, opens tools/blender/viewer.html in Chromium (CDN URLs of three.min.js,
 * GLTFLoader.js and OrbitControls.js are answered from a local three@0.128.0, every other
 * external request is blocked and reported), writes the PNG and prints ONE JSON line on
 * stdout: node names, hierarchy, triangles, draw calls, materials, bounds, errors, warnings.
 * Human-readable notes go to stderr.
 *
 * Exit code: 0 ok, 2 console/page/network errors (png and JSON still written), 1 failure.
 * Local three.js: $THREE_DIR, else the session scratchpad copy, else require.resolve('three').
 */
'use strict';

const fs = require( 'fs' );
const os = require( 'os' );
const path = require( 'path' );
const { spawn } = require( 'child_process' );

const TOOLS = __dirname;
const REPO = path.resolve( TOOLS, '..', '..' );
const CDN = {
	'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js': 'build/three.min.js',
	'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js': 'examples/js/loaders/GLTFLoader.js',
	'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js': 'examples/js/controls/OrbitControls.js',
};
const THREE_CANDIDATES = [
	process.env.THREE_DIR,
	'/tmp/claude-0/s/146648185122/scratchpad/three/node_modules/three',
	path.join( TOOLS, 'node_modules', 'three' ),
	path.join( REPO, 'node_modules', 'three' ),
];

function note( ...a ) {

	process.stderr.write( '[turntable] ' + a.join( ' ' ) + '\n' );

}

function usage( msg ) {

	if ( msg ) note( msg );
	note( 'usage: node tools/blender/turntable.js <model.gltf> <out.png> [--size 512] [--no-shadow] [--no-helpers] [--exposure 1] [--tonemap aces|none] [--json out.json] [--timeout 90]' );
	process.exit( 1 );

}

function parseArgs( argv ) {

	const o = { size: 512, shadow: true, helpers: true, exposure: 1, tonemap: 'aces', json: null, timeout: 90, pos: [] };
	for ( let i = 0; i < argv.length; i ++ ) {

		const a = argv[ i ];
		const val = () => {

			if ( i + 1 >= argv.length ) usage( 'missing value for ' + a );
			return argv[ ++ i ];

		};
		if ( a === '--size' ) o.size = parseInt( val(), 10 );
		else if ( a === '--no-shadow' ) o.shadow = false;
		else if ( a === '--no-helpers' ) o.helpers = false;
		else if ( a === '--exposure' ) o.exposure = parseFloat( val() );
		else if ( a === '--tonemap' ) o.tonemap = val();
		else if ( a === '--json' ) o.json = val();
		else if ( a === '--timeout' ) o.timeout = parseFloat( val() );
		else if ( a === '-h' || a === '--help' ) usage();
		else if ( a.startsWith( '--' ) ) usage( 'unknown option ' + a );
		else o.pos.push( a );

	}
	if ( o.pos.length !== 2 ) usage();
	if ( ! ( o.size >= 128 && o.size <= 2048 ) ) usage( '--size must be 128..2048' );
	return o;

}

function findThree() {

	const tried = [];
	const ok = ( dir ) => {

		try {

			const pkg = JSON.parse( fs.readFileSync( path.join( dir, 'package.json' ), 'utf8' ) );
			return pkg.version === '0.128.0' && Object.values( CDN ).every( ( f ) => fs.existsSync( path.join( dir, f ) ) );

		} catch ( e ) {

			return false;

		}

	};
	for ( const dir of THREE_CANDIDATES ) {

		if ( ! dir ) continue;
		tried.push( dir );
		if ( ok( dir ) ) return dir;

	}
	try {

		const dir = path.dirname( require.resolve( 'three/package.json', { paths: [ TOOLS, REPO, process.cwd() ] } ) );
		tried.push( dir );
		if ( ok( dir ) ) return dir;

	} catch ( e ) { /* not installed */ }
	note( 'three@0.128.0 not found in: ' + tried.join( ', ' ) );
	note( 'fix: npm install --prefix <dir> three@0.128.0 and set THREE_DIR=<dir>/node_modules/three' );
	process.exit( 1 );

}

function startServer() {

	return new Promise( ( resolve, reject ) => {

		// -I: isolated mode, nothing is imported from the working directory
		const proc = spawn( 'python3', [ '-I', '-u', '-m', 'http.server', '0', '--bind', '127.0.0.1', '--directory', REPO ],
			{ cwd: os.tmpdir(), stdio: [ 'ignore', 'pipe', 'pipe' ] } );
		let buf = '';
		const timer = setTimeout( () => {

			proc.kill();
			reject( new Error( 'http.server did not start: ' + buf ) );

		}, 15000 );
		const onData = ( d ) => {

			buf += d.toString();
			const m = buf.match( /port (\d+)/ );
			if ( m ) {

				clearTimeout( timer );
				proc.stdout.removeListener( 'data', onData );
				resolve( { proc, port: parseInt( m[ 1 ], 10 ) } );

			}

		};
		proc.stdout.on( 'data', onData );
		proc.stderr.on( 'data', () => { /* request log, ignored (HTTP errors are caught in the page) */ } );
		proc.on( 'error', ( e ) => {

			clearTimeout( timer );
			reject( e );

		} );
		proc.on( 'exit', ( code ) => {

			clearTimeout( timer );
			reject( new Error( 'http.server exited with ' + code + ': ' + buf ) );

		} );

	} );

}

async function main() {

	const opt = parseArgs( process.argv.slice( 2 ) );
	const modelPath = path.resolve( opt.pos[ 0 ] );
	const outPath = path.resolve( opt.pos[ 1 ] );
	if ( ! fs.existsSync( modelPath ) ) usage( 'model not found: ' + modelPath );
	fs.mkdirSync( path.dirname( outPath ), { recursive: true } );
	const threeDir = findThree();
	const { chromium } = require( 'playwright' );

	// models inside the repo are served by http.server, others through /__ext__/
	const rel = path.relative( REPO, modelPath );
	const inRepo = ! rel.startsWith( '..' ) && ! path.isAbsolute( rel );
	const extDir = path.dirname( modelPath );
	const modelUrl = inRepo ? '/' + rel.split( path.sep ).map( encodeURIComponent ).join( '/' )
		: '/__ext__/' + encodeURIComponent( path.basename( modelPath ) );

	const errors = [];
	const warnings = [];
	const blocked = new Set();
	let server = null;
	let browser = null;
	const cleanup = () => {

		if ( server ) server.proc.kill();
		server = null;

	};
	process.on( 'exit', cleanup );

	try {

		server = await startServer();
		const origin = 'http://127.0.0.1:' + server.port;
		browser = await chromium.launch( { args: [ '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist' ] } );
		const W = opt.size * 2;
		const context = await browser.newContext( { viewport: { width: W, height: W }, deviceScaleFactor: 1 } );
		const page = await context.newPage();
		page.on( 'console', ( msg ) => {

			const t = msg.type();
			const text = msg.text();
			if ( t === 'error' ) errors.push( 'console.error: ' + text );
			else if ( t === 'warning' && ! /GPU stall due to ReadPixels/.test( text ) ) warnings.push( text ); // screenshot readback notice

		} );
		page.on( 'pageerror', ( e ) => errors.push( 'page error: ' + ( e && e.message ) ) );
		page.on( 'requestfailed', ( req ) => {

			if ( ! blocked.has( req.url() ) ) errors.push( 'request failed: ' + req.url() + ' (' + ( req.failure() && req.failure().errorText ) + ')' );

		} );
		page.on( 'response', ( res ) => {

			if ( res.status() >= 400 ) errors.push( 'HTTP ' + res.status() + ': ' + res.url() );

		} );
		await page.route( '**/*', async ( route ) => {

			const url = route.request().url();
			if ( CDN[ url ] ) {

				return route.fulfill( { path: path.join( threeDir, CDN[ url ] ), contentType: 'application/javascript; charset=utf-8',
					headers: { 'Access-Control-Allow-Origin': '*' } } );

			}
			if ( url.startsWith( origin + '/__ext__/' ) ) {

				const name = decodeURIComponent( url.slice( ( origin + '/__ext__/' ).length ).split( /[?#]/ )[ 0 ] );
				const file = path.resolve( extDir, name );
				if ( file.startsWith( extDir + path.sep ) && fs.existsSync( file ) ) return route.fulfill( { path: file } );
				return route.fulfill( { status: 404, body: 'not found' } );

			}
			if ( url.startsWith( origin + '/' ) ) return route.continue();
			blocked.add( url );
			errors.push( 'blocked external request: ' + url );
			return route.abort( 'blockedbyclient' );

		} );

		const q = new URLSearchParams( { model: modelUrl, size: String( opt.size ), shadow: opt.shadow ? '1' : '0',
			helpers: opt.helpers ? '1' : '0', exposure: String( opt.exposure ), tonemap: opt.tonemap,
			title: path.basename( modelPath ) } );
		await page.goto( origin + '/tools/blender/viewer.html?' + q.toString(), { waitUntil: 'load' } );
		let tt = null;
		try {

			await page.waitForFunction( () => window.__TT && window.__TT.status !== 'loading', null, { timeout: opt.timeout * 1000 } );

		} catch ( e ) {

			errors.push( 'timeout: viewer did not finish within ' + opt.timeout + ' s' );

		}
		tt = await page.evaluate( () => window.__TT || null ).catch( () => null );
		await page.screenshot( { path: outPath, clip: { x: 0, y: 0, width: W, height: W } } );
		const stats = ( tt && tt.stats ) || {};
		const pageErrors = ( tt && tt.errors ) || [];
		const allErrors = errors.concat( pageErrors.filter( ( e ) => errors.indexOf( e ) < 0 ) );
		const result = Object.assign( { ok: allErrors.length === 0 && !! ( tt && tt.stats ) }, stats, {
			file: inRepo ? rel.split( path.sep ).join( '/' ) : modelPath,
			png: outPath,
			errors: allErrors,
			warnings: warnings.concat( ( tt && tt.warnings ) || [] ),
		} );
		if ( ! ( tt && tt.stats ) && allErrors.length === 0 ) result.errors.push( 'viewer produced no stats' );
		const line = JSON.stringify( result );
		if ( opt.json ) fs.writeFileSync( path.resolve( opt.json ), line + '\n' );
		if ( tt && tt.stats ) note( `${result.file}: ${result.triangles} tris, ${result.drawCalls} draw calls, nodes [${result.nodes.join( ', ' )}]` );
		else note( `${result.file}: model did not load` );
		note( `wrote ${outPath}` );
		for ( const e of result.errors ) note( 'ERROR ' + e );
		for ( const w of result.warnings ) note( 'warning ' + w );
		process.stdout.write( line + '\n' );
		await browser.close();
		browser = null;
		cleanup();
		process.exitCode = result.errors.length ? 2 : 0;

	} catch ( e ) {

		note( 'FAILED: ' + ( e.stack || e ) );
		if ( browser ) await browser.close().catch( () => {} );
		cleanup();
		process.exitCode = 1;

	}

}

main();
