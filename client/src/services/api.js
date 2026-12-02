import axios from 'axios';
const api=axios.create({baseURL:import.meta.env.VITE_API_URL||'http://localhost:5000/api/v1',headers:{'Content-Type':'application/json'}});
api.interceptors.request.use(config=>{const token=localStorage.getItem('taskflow_token');if(token)config.headers.Authorization=`Bearer ${token}`;return config;});
api.interceptors.response.use(response=>response.data,(error)=>{if(error.response?.status===401){localStorage.removeItem('taskflow_token');localStorage.removeItem('taskflow_user');if(window.location.pathname!=='/login'&&window.location.pathname!=='/register')window.location.href='/login';}return Promise.reject(error.response?.data||{message:error.message||'Network error'});});
export const dataOf=response=>response?.data;
export default api;