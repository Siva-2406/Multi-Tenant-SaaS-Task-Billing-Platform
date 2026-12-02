export function send(res, data = null, message = 'Success', status = 200) {
  return res.status(status).json({ success: true, data, message });
}
