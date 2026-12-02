import {createContext,useContext,useEffect,useState} from 'react';

const AuthContext=createContext(null);
const ACCOUNTS_KEY='taskflow_local_accounts';
const SESSION_KEY='taskflow_local_session';

function readJson(key,fallback){try{return JSON.parse(localStorage.getItem(key)||'null')??fallback;}catch{return fallback;}}
function makeWorkspace(name,id){return {_id:id,name:name||'My workspace',slug:(name||'my-workspace').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''),plan:'free',settings:{timezone:'Asia/Kolkata'}};}

export function AuthProvider({children}){
  const [user,setUser]=useState(()=>readJson('taskflow_user',null));
  const [workspace,setWorkspace]=useState(()=>readJson('taskflow_workspace',null));
  const [loading,setLoading]=useState(true);

  useEffect(()=>{
    const session=readJson(SESSION_KEY,null);
    if(session?.user){setUser(session.user);setWorkspace(session.workspace);localStorage.setItem('taskflow_user',JSON.stringify(session.user));localStorage.setItem('taskflow_workspace',JSON.stringify(session.workspace));}
    else {setUser(null);setWorkspace(null);}
    setLoading(false);
  },[]);

  const login=async({email,password})=>{
    const accounts=readJson(ACCOUNTS_KEY,[]);
    const account=accounts.find(item=>item.email.toLowerCase()===String(email).trim().toLowerCase()&&item.password===password);
    if(!account)throw new Error('Invalid email or password. Create an account first.');
    const nextUser=account.user;
    const nextWorkspace=account.workspace;
    localStorage.setItem(SESSION_KEY,JSON.stringify({user:nextUser,workspace:nextWorkspace}));
    localStorage.setItem('taskflow_user',JSON.stringify(nextUser));
    localStorage.setItem('taskflow_workspace',JSON.stringify(nextWorkspace));
    localStorage.setItem('taskflow_token','local-demo-session');
    setUser(nextUser);setWorkspace(nextWorkspace);
    return nextUser;
  };

  const register=async(details)=>{
    const accounts=readJson(ACCOUNTS_KEY,[]);
    const email=String(details.email||'').trim().toLowerCase();
    if(accounts.some(item=>item.email.toLowerCase()===email))throw new Error('An account with this email already exists. Please sign in.');
    const id=globalThis.crypto?.randomUUID?.()||String(Date.now());
    const tenantId='local-'+id;
    const nextUser={_id:'user-'+id,tenantId,name:String(details.name||'').trim(),email,role:'Owner',status:'active'};
    const nextWorkspace=makeWorkspace(details.workspaceName,tenantId);
    accounts.push({email,password:details.password,user:nextUser,workspace:nextWorkspace});
    localStorage.setItem(ACCOUNTS_KEY,JSON.stringify(accounts));
    localStorage.setItem(SESSION_KEY,JSON.stringify({user:nextUser,workspace:nextWorkspace}));
    localStorage.setItem('taskflow_user',JSON.stringify(nextUser));
    localStorage.setItem('taskflow_workspace',JSON.stringify(nextWorkspace));
    localStorage.setItem('taskflow_token','local-demo-session');
    setUser(nextUser);setWorkspace(nextWorkspace);
    return nextUser;
  };

  const logout=async()=>{
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem('taskflow_token');
    localStorage.removeItem('taskflow_user');
    localStorage.removeItem('taskflow_workspace');
    setUser(null);setWorkspace(null);
  };

  return <AuthContext.Provider value={{user,workspace,setWorkspace,loading,login,register,logout,setUser}}>{children}</AuthContext.Provider>;
}
export const useAuth=()=>useContext(AuthContext);
