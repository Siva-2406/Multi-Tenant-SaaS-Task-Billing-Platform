import {PLANS} from '../config/plans.js';import Subscription from '../models/Subscription.js';import Invoice from '../models/Invoice.js';import {send} from '../utils/respond.js';
export async function plans(_req,res){return send(res,Object.entries(PLANS).map(([id,plan])=>({id,...plan})));}
export async function subscription(req,res){return send(res,await Subscription.findOne({tenantId:req.tenantId}));}
export async function invoices(req,res){return send(res,await Invoice.find({tenantId:req.tenantId}).sort({createdAt:-1}));}