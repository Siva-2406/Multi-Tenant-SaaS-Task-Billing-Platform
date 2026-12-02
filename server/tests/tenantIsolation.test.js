import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { tenantFilter } from '../src/middleware/tenantScope.js';
import { PLANS, getPlan } from '../src/config/plans.js';
import Tenant from '../src/models/Tenant.js';
import User from '../src/models/User.js';
import Project from '../src/models/Project.js';
import Task from '../src/models/Task.js';
import Comment from '../src/models/Comment.js';
import Invoice from '../src/models/Invoice.js';
import Subscription from '../src/models/Subscription.js';
import ActivityLog from '../src/models/ActivityLog.js';

const tenantA = new mongoose.Types.ObjectId();
const tenantB = new mongoose.Types.ObjectId();
const taskFromB = new mongoose.Types.ObjectId();

test('tenant query filter always forces the authenticated tenant', () => {
  const req = { user: { tenantId: tenantA } };
  assert.deepEqual(tenantFilter(req, { _id: taskFromB }), { _id: taskFromB, tenantId: tenantA });
  assert.deepEqual(tenantFilter(req, { tenantId: tenantB, _id: taskFromB }), { tenantId: tenantA, _id: taskFromB });
});

test('tenant filter retains safe query predicates while overriding tenant input', () => {
  const req = { user: { tenantId: tenantA } };
  const filter = tenantFilter(req, { status: 'todo', priority: 'high', tenantId: tenantB });
  assert.equal(filter.tenantId, tenantA);
  assert.equal(filter.status, 'todo');
  assert.equal(filter.priority, 'high');
});

test('every tenant-owned model requires tenantId', () => {
  for (const model of [User, Project, Task, Comment, Invoice, Subscription, ActivityLog]) {
    assert.equal(model.schema.path('tenantId').options.required, true, `${model.modelName} must require tenantId`);
  }
});

test('user email uniqueness is scoped to a tenant, not global', () => {
  const indexes = User.schema.indexes().map(([keys, options]) => ({ keys, options }));
  assert.ok(indexes.some(x => x.keys.tenantId === 1 && x.keys.email === 1 && x.options.unique === true));
  assert.ok(!indexes.some(x => x.keys.email === 1 && Object.keys(x.keys).length === 1 && x.options.unique === true));
});

test('plan catalogue defines expected prices and capacity limits', () => {
  assert.deepEqual(Object.keys(PLANS), ['free', 'pro', 'business']);
  assert.equal(getPlan('free').price, 0);
  assert.equal(getPlan('pro').seats, 10);
  assert.equal(getPlan('business').tasks, null);
  assert.equal(getPlan('unknown'), null);
});

test('tenant-owned invoice uniqueness is scoped by tenant', () => {
  const indexes = Invoice.schema.indexes().map(([keys, options]) => ({ keys, options }));
  assert.ok(indexes.some(x => x.keys.tenantId === 1 && x.keys.invoiceNumber === 1 && x.options.unique === true));
});
