import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { connectDatabase } from '../config/database.js';
import Tenant from '../models/Tenant.js';
import User from '../models/User.js';
import Project from '../models/Project.js';
import Task from '../models/Task.js';
import Invoice from '../models/Invoice.js';
import Subscription from '../models/Subscription.js';
import Comment from '../models/Comment.js';
import ActivityLog from '../models/ActivityLog.js';

const DEMOS = [
  { slug: 'demo-alpha', name: 'Demo Alpha', email: 'owner@demo.taskflow.test', plan: 'free' },
  { slug: 'demo-beta', name: 'Demo Beta', email: 'owner2@demo.taskflow.test', plan: 'pro' }
];
async function seed() {
  await connectDatabase();
  try {
    const existing = await Tenant.find({ slug: { $in: DEMOS.map(x => x.slug) } }).select('_id slug');
    const ids = existing.map(x => x._id);
    // Remove only records owned by the two demo tenants; never touch customer subscriptions.
    if (ids.length) await Promise.all([
      User.deleteMany({ tenantId: { $in: ids } }), Project.deleteMany({ tenantId: { $in: ids } }),
      Task.deleteMany({ tenantId: { $in: ids } }), Comment.deleteMany({ tenantId: { $in: ids } }),
      Invoice.deleteMany({ tenantId: { $in: ids } }), Subscription.deleteMany({ tenantId: { $in: ids } }),
      ActivityLog.deleteMany({ tenantId: { $in: ids } }), Tenant.deleteMany({ _id: { $in: ids } })
    ]);
    const passwordHash = await bcrypt.hash('DemoPass123!', 12);
    for (const demo of DEMOS) {
      const tenant = await Tenant.create({ name: demo.name, slug: demo.slug, plan: demo.plan });
      const owner = await User.create({ tenantId: tenant._id, name: `${demo.name} Owner`, email: demo.email, passwordHash, role: 'Owner' });
      tenant.ownerId = owner._id;
      await tenant.save();
      const member = await User.create({ tenantId: tenant._id, name: 'Demo Member', email: `${demo.slug}-member@demo.taskflow.test`, passwordHash, role: 'Member' });
      await Subscription.create({ tenantId: tenant._id, plan: demo.plan, billingProvider: 'simulated', status: 'active' });
      const project = await Project.create({ tenantId: tenant._id, name: 'Demo Website Launch', description: 'Seed project for the Taskflow demonstration.', createdBy: owner._id });
      await Task.create([
        { tenantId: tenant._id, title: 'Demo prepare project brief', status: 'todo', priority: 'high', projectId: project._id, assigneeId: owner._id, createdBy: owner._id, updatedBy: owner._id },
        { tenantId: tenant._id, title: 'Demo implement dashboard', status: 'in_progress', priority: 'medium', projectId: project._id, assigneeId: member._id, createdBy: owner._id, updatedBy: owner._id },
        { tenantId: tenant._id, title: 'Demo review release', status: 'done', priority: 'low', projectId: project._id, assigneeId: owner._id, createdBy: owner._id, updatedBy: owner._id }
      ]);
      await Invoice.create({ tenantId: tenant._id, invoiceNumber: `DEMO-${demo.slug.toUpperCase()}`, plan: demo.plan, amount: demo.plan === 'pro' ? 1900 : 0, currency: 'usd', status: 'paid', paidAt: new Date() });
    }
    console.log('Seeded Demo Alpha and Demo Beta. Password for all demo users: DemoPass123!');
  } finally {
    await mongoose.disconnect();
  }
}
seed().catch(error => { console.error('Seed failed:', error); process.exitCode = 1; });
