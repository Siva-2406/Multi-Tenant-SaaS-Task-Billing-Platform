import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import request from 'supertest';

const mongoUri = process.env.TEST_MONGODB_URI;
test('tenant A cannot read, update or delete tenant B task through API', { skip: !mongoUri && 'Set TEST_MONGODB_URI to run MongoDB integration tests.' }, async () => {
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = mongoUri;
  process.env.JWT_SECRET ||= 'taskflow-integration-test-secret-at-least-32-characters';
  const [{ default: app }, { default: Tenant }, { default: User }, { default: Task }] = await Promise.all([
    import('../server.js'), import('../src/models/Tenant.js'), import('../src/models/User.js'), import('../src/models/Task.js')
  ]);
  await mongoose.connect(mongoUri);
  const suffix = new mongoose.Types.ObjectId().toString();
  let tenantA, tenantB;
  try {
    tenantA = await Tenant.create({ name: 'Isolation A', slug: `isolation-a-${suffix}` });
    tenantB = await Tenant.create({ name: 'Isolation B', slug: `isolation-b-${suffix}` });
    const [ownerA, ownerB] = await User.create([
      { tenantId: tenantA._id, name: 'Owner A', email: `a-${suffix}@test.invalid`, passwordHash: 'not-used-in-test', role: 'Owner' },
      { tenantId: tenantB._id, name: 'Owner B', email: `b-${suffix}@test.invalid`, passwordHash: 'not-used-in-test', role: 'Owner' }
    ]);
    const taskB = await Task.create({ tenantId: tenantB._id, title: 'Tenant B private task', status: 'todo', priority: 'high', createdBy: ownerB._id, updatedBy: ownerB._id });
    const tokenA = jwt.sign({ sub: ownerA._id.toString() }, process.env.JWT_SECRET, { expiresIn: '5m' });
    const auth = { Authorization: `Bearer ${tokenA}` };

    const read = await request(app).get(`/api/v1/tasks/${taskB._id}`).set(auth);
    assert.equal(read.status, 404, 'cross-tenant read must appear not found');
    const update = await request(app).patch(`/api/v1/tasks/${taskB._id}`).set(auth).send({ title: 'Compromised title' });
    assert.equal(update.status, 404, 'cross-tenant update must appear not found');
    const remove = await request(app).delete(`/api/v1/tasks/${taskB._id}`).set(auth);
    assert.equal(remove.status, 404, 'cross-tenant delete must appear not found');

    const unchanged = await Task.findById(taskB._id);
    assert.equal(unchanged.title, 'Tenant B private task', 'tenant B record must remain unchanged');
  } finally {
    if (tenantA || tenantB) {
      const ids = [tenantA?._id, tenantB?._id].filter(Boolean);
      await Promise.all([Task.deleteMany({ tenantId: { $in: ids } }), User.deleteMany({ tenantId: { $in: ids } }), Tenant.deleteMany({ _id: { $in: ids } })]);
    }
    await mongoose.disconnect();
  }
});
