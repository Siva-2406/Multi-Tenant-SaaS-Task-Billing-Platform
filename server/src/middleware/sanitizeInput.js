import {cleanObject} from '../utils/sanitize.js';
// Stripe signature verification requires the exact raw Buffer; never mutate it.
export function sanitizeInput(req,_res,next){
  if(Buffer.isBuffer(req.body)) return next();
  if(req.body&&typeof req.body==='object') req.body=cleanObject(req.body);
  next();
}
