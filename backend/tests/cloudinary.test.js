const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { once } = require('node:events');
const { app } = require('../app');
const { firmarToken } = require('../config/jwt');
const neon = require('../neon');

test('la firma de Cloudinary exige un rol de edición y mantiene el secreto en el servidor', async t => {
  const poolOriginal = neon.pool;
  neon.pool = {};
  t.after(() => { neon.pool = poolOriginal; });
  const roles = new Map([[1, 'Administrador General'], [2, 'Administrador'], [3, 'Usuario']]);
  const email = 'prueba@example.com';
  t.mock.method(neon, 'query', async (sql, [id]) => ({
    rows: roles.has(id) ? [{ id, email, rol: roles.get(id) }] : [],
  }));

  const secret = 'secreto-ficticio-cloudinary';
  const config = {
    CLOUDINARY_CLOUD_NAME: 'synapse-demo',
    CLOUDINARY_API_KEY: '123456789',
    CLOUDINARY_API_SECRET: secret,
  };
  const original = Object.keys(config).map(key => [key, process.env[key]]);
  Object.assign(process.env, config);
  t.after(() => {
    for (const [key, value] of original) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}/api/multimedia/firma`;
  const pedirFirma = id => {
    // El backend consulta el rol actual, aunque el token conserve un rol anterior.
    const token = firmarToken({ id, email, rol: 'Administrador General' }).token;
    return fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  };

  assert.equal((await fetch(url, { method: 'POST' })).status, 401);
  assert.equal((await pedirFirma(3)).status, 403);

  for (const id of [1, 2]) {
    const response = await pedirFirma(id);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const body = await response.text();
    assert.ok(!body.includes(secret));
    const { cloudName, fields } = JSON.parse(body).data;
    const { allowed_formats, overwrite, public_id, timestamp, api_key, signature } = fields;
    assert.equal(cloudName, 'synapse-demo');
    assert.equal(api_key, '123456789');
    assert.equal(allowed_formats, 'jpg,png,webp');
    assert.equal(overwrite, 'false');
    assert.match(public_id, /^synapse-militaria\/catalogo\/[a-f0-9-]{36}$/);
    assert.ok(Math.abs(Number(timestamp) - Date.now() / 1000) < 5);
    const payload = `allowed_formats=jpg,png,webp&overwrite=false&public_id=${public_id}&timestamp=${timestamp}`;
    assert.equal(signature, createHash('sha256').update(payload + secret).digest('hex'));
  }

  process.env.CLOUDINARY_API_SECRET = '';
  const response = await pedirFirma(1);
  assert.equal(response.status, 503);
  assert.match((await response.json()).message, /no está configurada/);
});
