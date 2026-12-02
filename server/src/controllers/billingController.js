import Stripe from 'stripe';
import { randomUUID } from 'node:crypto';
import { PLANS, getPlan } from '../config/plans.js';
import Subscription from '../models/Subscription.js';
import Invoice from '../models/Invoice.js';
import Tenant from '../models/Tenant.js';
import User from '../models/User.js';
import Task from '../models/Task.js';
import ActivityLog from '../models/ActivityLog.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { send } from '../utils/respond.js';

let stripeClient;
function stripe() {
  if (env.paymentMode !== 'stripe' || !env.stripeSecretKey) throw new AppError('Stripe is not configured. Set PAYMENT_MODE=stripe and STRIPE_SECRET_KEY.', 503, 'STRIPE_NOT_CONFIGURED');
  if (!stripeClient) stripeClient = new Stripe(env.stripeSecretKey);
  return stripeClient;
}
function invoiceNumber(prefix='TF') { return `${prefix}-${Date.now()}-${randomUUID().slice(0,8).toUpperCase()}`; }
async function recordInvoice({tenantId,plan,amount,currency='usd',status='paid',externalId,periodStart,periodEnd,pdfUrl}) {
  const number = externalId ? `stripe-${externalId}` : invoiceNumber();
  return Invoice.findOneAndUpdate({tenantId,invoiceNumber:number},{$setOnInsert:{tenantId,invoiceNumber:number,plan,amount,currency,status,periodStart,periodEnd,pdfUrl,paidAt:status==='paid'?new Date():undefined}},{upsert:true,new:true});
}
async function applyPlan(tenantId,plan,status='active',provider='simulated',extra={}) {
  const subscription = await Subscription.findOneAndUpdate({tenantId},{$set:{plan,status,billingProvider:provider,...extra}},{new:true,upsert:true,setDefaultsOnInsert:true});
  await Tenant.updateOne({_id:tenantId},{$set:{plan}});
  return subscription;
}
async function assertDowngradeFits(tenantId,planKey) {
  const plan=getPlan(planKey);
  const [seats,tasks]=await Promise.all([User.countDocuments({tenantId,status:{$in:['active','invited']}}),Task.countDocuments({tenantId})]);
  if (plan.seats!==null && seats>plan.seats) throw new AppError(`This workspace has ${seats} seats; ${plan.name} allows ${plan.seats}. Remove members before downgrading.`,409,'PLAN_SEAT_LIMIT',{used:seats,limit:plan.seats});
  if (plan.tasks!==null && tasks>plan.tasks) throw new AppError(`This workspace has ${tasks} tasks; ${plan.name} allows ${plan.tasks}. Archive tasks before downgrading.`,409,'PLAN_TASK_LIMIT',{used:tasks,limit:plan.tasks});
}
export async function plans(_req,res){return send(res,Object.entries(PLANS).map(([id,plan])=>({id,...plan})));}
export async function subscription(req,res){return send(res,await Subscription.findOne({tenantId:req.tenantId}));}
export async function invoices(req,res){return send(res,await Invoice.find({tenantId:req.tenantId}).sort({createdAt:-1}));}

export async function checkout(req,res) {
  const planKey=req.body.plan;
  const plan=getPlan(planKey);
  if (!plan || planKey==='free') throw new AppError('Choose a valid paid plan.',400,'INVALID_PLAN');
  const current=await Subscription.findOne({tenantId:req.tenantId});
  if (current?.plan===planKey && current.status==='active') throw new AppError('This workspace is already on that plan.',409,'PLAN_ALREADY_ACTIVE');
  if (env.paymentMode==='simulated') {
    const sub=await applyPlan(req.tenantId,planKey,'active','simulated',{cancelAtPeriodEnd:false,currentPeriodStart:new Date(),currentPeriodEnd:new Date(Date.now()+30*86400000)});
    await recordInvoice({tenantId:req.tenantId,plan:planKey,amount:plan.price*100,status:'paid',periodStart:sub.currentPeriodStart,periodEnd:sub.currentPeriodEnd});
    await ActivityLog.create({tenantId:req.tenantId,actorId:req.user._id,action:'billing.simulated_payment',entityType:'Subscription',entityId:sub._id,metadata:{plan:planKey}});
    return send(res,{mode:'simulated',subscription:sub},'Simulated payment completed.',200);
  }
  const client=stripe();
  // Reuse an existing Stripe subscription for upgrades instead of creating a second recurring charge.
  if(current?.providerSubscriptionId && current.billingProvider==='stripe') {
    const remote=await client.subscriptions.retrieve(current.providerSubscriptionId);
    let priceId=planKey==='pro'?env.stripePricePro:env.stripePriceBusiness;
    if(!priceId) {
      const product=await client.products.create({name:`Taskflow ${plan.name}`});
      const price=await client.prices.create({product:product.id,currency:'usd',unit_amount:plan.price*100,recurring:{interval:'month'}});
      priceId=price.id;
    }
    const updated=await client.subscriptions.update(remote.id,{items:[{id:remote.items.data[0].id,price:priceId}],proration_behavior:'create_prorations',metadata:{tenantId:String(req.tenantId),plan:planKey}});
    const sub=await applyPlan(req.tenantId,planKey,updated.status==='trialing'?'trialing':'active','stripe',{providerCustomerId:updated.customer,providerSubscriptionId:updated.id,currentPeriodStart:updated.current_period_start?new Date(updated.current_period_start*1000):new Date(),currentPeriodEnd:updated.current_period_end?new Date(updated.current_period_end*1000):null,cancelAtPeriodEnd:Boolean(updated.cancel_at_period_end)});
    return send(res,{mode:'stripe',subscription:sub},'Subscription updated with prorated billing.');
  }
  let customerId=current?.providerCustomerId;
  if(!customerId){const customer=await client.customers.create({email:req.user.email,name:req.user.name,metadata:{tenantId:String(req.tenantId)}});customerId=customer.id;}
  const priceId=planKey==='pro'?env.stripePricePro:env.stripePriceBusiness;
  const lineItem=priceId?{price:priceId,quantity:1}:{price_data:{currency:'usd',unit_amount:plan.price*100,recurring:{interval:'month'},product_data:{name:`Taskflow ${plan.name}`}},quantity:1};
  const session=await client.checkout.sessions.create({mode:'subscription',customer:customerId,line_items:[lineItem],success_url:`${env.clientUrl}/billing?checkout=success`,cancel_url:`${env.clientUrl}/billing?checkout=cancelled`,client_reference_id:String(req.tenantId),metadata:{tenantId:String(req.tenantId),userId:String(req.user._id),plan:planKey},subscription_data:{metadata:{tenantId:String(req.tenantId),plan:planKey}}});
  await Subscription.findOneAndUpdate({tenantId:req.tenantId},{$set:{providerCustomerId:customerId,billingProvider:'stripe'}},{upsert:true});
  return send(res,{mode:'stripe',checkoutUrl:session.url,sessionId:session.id},'Stripe Checkout session created.',201);
}
export async function simulatePayment(req,res) {
  if(env.paymentMode!=='simulated') throw new AppError('Simulated payments are disabled.',404,'NOT_FOUND');
  return checkout({...req,body:req.body},res);
}
export async function cancel(req,res) {
  const sub=await Subscription.findOne({tenantId:req.tenantId});
  if(!sub || sub.plan==='free') throw new AppError('There is no paid subscription to cancel.',409,'NO_PAID_SUBSCRIPTION');
  if(sub.billingProvider==='stripe' && sub.providerSubscriptionId && env.paymentMode==='stripe') {
    const updated=await stripe().subscriptions.update(sub.providerSubscriptionId,{cancel_at_period_end:true});
    sub.cancelAtPeriodEnd=Boolean(updated.cancel_at_period_end);sub.currentPeriodEnd=updated.current_period_end?new Date(updated.current_period_end*1000):sub.currentPeriodEnd;await sub.save();
  } else {sub.cancelAtPeriodEnd=true;await sub.save();}
  return send(res,sub,'Subscription will remain active until the current period ends.');
}
export async function downgrade(req,res) {
  const planKey=req.body.plan;
  if(!getPlan(planKey)) throw new AppError('Choose a valid plan.',400,'INVALID_PLAN');
  const sub=await Subscription.findOne({tenantId:req.tenantId});
  if(!sub) throw new AppError('Subscription not found.',404,'SUBSCRIPTION_NOT_FOUND');
  if(PLANS[planKey].price >= PLANS[sub.plan].price) throw new AppError('Choose a lower-priced plan.',400,'NOT_A_DOWNGRADE');
  await assertDowngradeFits(req.tenantId,planKey);
  if(sub.billingProvider==='stripe' && sub.providerSubscriptionId && env.paymentMode==='stripe' && planKey!=='free') {
    let priceId=planKey==='pro'?env.stripePricePro:env.stripePriceBusiness;
    const remote=await stripe().subscriptions.retrieve(sub.providerSubscriptionId);
    if(!priceId) {
      const product=await stripe().products.create({name:`Taskflow ${PLANS[planKey].name}`});
      const price=await stripe().prices.create({product:product.id,currency:'usd',unit_amount:PLANS[planKey].price*100,recurring:{interval:'month'}});
      priceId=price.id;
    }
    await stripe().subscriptions.update(sub.providerSubscriptionId,{items:[{id:remote.items.data[0].id,price:priceId}],proration_behavior:'create_prorations',metadata:{tenantId:String(req.tenantId),plan:planKey}});
    sub.plan=planKey;sub.cancelAtPeriodEnd=false;await sub.save();await Tenant.updateOne({_id:req.tenantId},{$set:{plan:planKey}});
    return send(res,sub,'Plan changed in Stripe.');
  }
  if(sub.billingProvider==='stripe' && sub.providerSubscriptionId && env.paymentMode==='stripe' && planKey==='free') await stripe().subscriptions.cancel(sub.providerSubscriptionId);
  const updated=await applyPlan(req.tenantId,planKey,'active',sub.billingProvider,{providerSubscriptionId:null,cancelAtPeriodEnd:false,currentPeriodStart:new Date(),currentPeriodEnd:null});
  return send(res,updated,'Plan changed successfully.');
}

export async function webhook(req,res) {
  if(env.paymentMode!=='stripe') return send(res,{received:true,mode:'simulated'},'Webhook ignored in simulated mode.');
  if(!env.stripeWebhookSecret) throw new AppError('Stripe webhook secret is not configured.',503,'STRIPE_WEBHOOK_NOT_CONFIGURED');
  let event;
  try {event=stripe().webhooks.constructEvent(req.body,req.headers['stripe-signature'],env.stripeWebhookSecret);}
  catch(error){throw new AppError(`Invalid Stripe webhook signature: ${error.message}`,400,'INVALID_STRIPE_SIGNATURE');}
  const obj=event.data.object;
  if(event.type==='checkout.session.completed' && obj.mode==='subscription') {
    const tenantId=obj.metadata?.tenantId;const planKey=obj.metadata?.plan;
    if(tenantId && getPlan(planKey)) {
      const remote=await stripe().subscriptions.retrieve(obj.subscription);
      await applyPlan(tenantId,planKey,remote.status==='trialing'?'trialing':'active','stripe',{providerCustomerId:obj.customer,providerSubscriptionId:remote.id,currentPeriodStart:remote.current_period_start?new Date(remote.current_period_start*1000):new Date(),currentPeriodEnd:remote.current_period_end?new Date(remote.current_period_end*1000):null,cancelAtPeriodEnd:Boolean(remote.cancel_at_period_end)});
    }
  }
  if(event.type==='customer.subscription.updated' || event.type==='customer.subscription.deleted') {
    const tenantId=obj.metadata?.tenantId;const planKey=obj.metadata?.plan;
    if(tenantId) {
      const status=event.type==='customer.subscription.deleted'?'canceled':(obj.status==='past_due'?'past_due':obj.status==='trialing'?'trialing':'active');
      const update={status,cancelAtPeriodEnd:Boolean(obj.cancel_at_period_end),...(status==='canceled'?{providerSubscriptionId:null}:{}),currentPeriodStart:obj.current_period_start?new Date(obj.current_period_start*1000):null,currentPeriodEnd:obj.current_period_end?new Date(obj.current_period_end*1000):null};
      if(getPlan(planKey)) update.plan=planKey;
      const sub=await Subscription.findOneAndUpdate({tenantId,providerSubscriptionId:obj.id},{$set:update},{new:true});
      if(sub && getPlan(planKey)) await Tenant.updateOne({_id:tenantId},{$set:{plan:planKey}});
      if(status==='canceled' && sub){sub.plan='free';await sub.save();await Tenant.updateOne({_id:tenantId},{$set:{plan:'free'}});}
    }
  }
  if(event.type==='invoice.paid' && obj.subscription) {
    const remote=await stripe().subscriptions.retrieve(obj.subscription);
    const tenantId=remote.metadata?.tenantId;const planKey=remote.metadata?.plan;
    if(tenantId && getPlan(planKey)) await recordInvoice({tenantId,plan:planKey,amount_paid:obj.amount_paid,amount:obj.amount_paid??0,currency:obj.currency||'usd',status:'paid',externalId:obj.id,periodStart:obj.period_start?new Date(obj.period_start*1000):undefined,periodEnd:obj.period_end?new Date(obj.period_end*1000):undefined,pdfUrl:obj.invoice_pdf});
  }
  return send(res,{received:true,eventType:event.type},'Webhook received.');
}
