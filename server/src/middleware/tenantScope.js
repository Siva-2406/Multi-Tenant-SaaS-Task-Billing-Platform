// Always bind tenant-owned queries to the authenticated user's tenant.
export const tenantFilter=(req,filter={})=>({...filter,tenantId:req.user.tenantId});
export const tenantFind=(Model,req,filter={})=>Model.find(tenantFilter(req,filter));
export const tenantFindOne=(Model,req,filter={})=>Model.findOne(tenantFilter(req,filter));