import {cleanObject} from '../utils/sanitize.js';
// Strip MongoDB operator keys and HTML from client-controlled JSON before validation/controllers.
export function sanitizeInput(req,_res,next){if(req.body&&typeof req.body==='object')req.body=cleanObject(req.body);next();}