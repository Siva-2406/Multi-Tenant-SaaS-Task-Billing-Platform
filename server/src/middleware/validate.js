import { validationResult } from 'express-validator';
import { AppError } from '../utils/AppError.js';
export const validate=(req,_res,next)=>{const errors=validationResult(req);if(!errors.isEmpty())return next(new AppError('Please correct the highlighted fields.',422,'VALIDATION_ERROR',errors.array().map(e=>({field:e.path,message:e.msg}))));next();};