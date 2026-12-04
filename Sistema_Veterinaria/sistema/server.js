require('dotenv').config();
const express = require('express');
const session = require('express-session');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const required = ['DB_HOST','DB_USER','DB_NAME','SESSION_SECRET','CPF_ENCRYPTION_KEY'];
for (const key of required) if (!process.env[key]) {
  console.error(`Configure ${key} no arquivo .env (consulte .env.example).`);
  process.exit(1);
}
if (process.env.CPF_ENCRYPTION_KEY.length !== 32) {
  console.error('CPF_ENCRYPTION_KEY deve conter exatamente 32 caracteres.');
  process.exit(1);
}
const pool = mysql.createPool({
  host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME, waitForConnections: true,
  connectionLimit: 10, dateStrings: true
});
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(session({
  name: 'vet.sid', secret: process.env.SESSION_SECRET,
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: false, maxAge: 30 * 60 * 1000 }
}));
app.use(express.static(__dirname));

app.get('/', (req, res) => {
  res.redirect('/login/');
});
const KEY = Buffer.from(process.env.CPF_ENCRYPTION_KEY, 'utf8');

function encryptCPF(cpf) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const encrypted = Buffer.concat([cipher.update(cpf.replace(/\D/g,''), 'utf8'), cipher.final()]);
  return [iv.toString('base64'), cipher.getAuthTag().toString('base64'), encrypted.toString('base64')].join('.');
}
function decryptCPF(value) {
  const [iv, tag, data] = String(value).split('.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', KEY, Buffer.from(iv,'base64'));
  decipher.setAuthTag(Buffer.from(tag,'base64'));
  return Buffer.concat([decipher.update(Buffer.from(data,'base64')), decipher.final()]).toString('utf8');
}
const asyncRoute = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);
function auth(req,res,next) {
  if (!req.session.user) return res.status(401).json({ error: 'Sessão expirada. Entre novamente.' });
  req.session.touch();
  next();
}
function validCPF(cpf) {
  const s = String(cpf || '').replace(/\D/g,'');
  if (s.length !== 11 || /^(\d)\1{10}$/.test(s)) return false;
  let sum=0; for(let i=0;i<9;i++) sum += Number(s[i])*(10-i);
  let d=(sum*10)%11; if(d===10)d=0; if(d!==Number(s[9]))return false;
  sum=0; for(let i=0;i<10;i++)sum+=Number(s[i])*(11-i);
  d=(sum*10)%11; if(d===10)d=0; return d===Number(s[10]);
}
app.post('/api/login', asyncRoute(async (req,res)=>{
  const email=String(req.body.email||'').trim().toLowerCase();
  const senha=String(req.body.senha||'');
  if(!email || !senha) return res.status(400).json({error:'Informe e-mail e senha.'});
  const [rows]=await pool.execute('SELECT id,nome,email,senha_hash FROM usuarios WHERE email=? AND ativo=1',[email]);
  if(!rows.length || !(await bcrypt.compare(senha,rows[0].senha_hash))) {
    return res.status(401).json({error:'E-mail ou senha inválidos.'});
  }
  req.session.regenerate(err=> {
    if(err) return res.status(500).json({error:'Não foi possível iniciar a sessão.'});
    req.session.user={id:rows[0].id,nome:rows[0].nome,email:rows[0].email};
    res.json({ok:true,user:req.session.user});
  });
}));
app.get('/api/me',auth,(req,res)=>res.json({user:req.session.user}));
app.post('/api/logout',auth,(req,res)=>req.session.destroy(()=>res.json({ok:true})));

app.get('/api/tutores',auth,asyncRoute(async(req,res)=>{
  const q=String(req.query.q||'').trim();
  const like=`%${q}%`;
  const [rows]=await pool.execute(
    `SELECT id,nome,cpf_criptografado,telefone,email,endereco,DATE_FORMAT(criado_em,'%Y-%m-%d') criado_em
     FROM tutores WHERE (?='' OR nome LIKE ? OR telefone LIKE ? OR email LIKE ?) ORDER BY nome`,
    [q,like,like,like]);
  res.json(rows.map(r=>({...r,cpf:decryptCPF(r.cpf_criptografado)})).map(({cpf_criptografado,...r})=>r));
}));
app.post('/api/tutores',auth,asyncRoute(async(req,res)=>{
  const {nome,cpf,telefone,email,endereco}=req.body;
  if(!nome?.trim() || !validCPF(cpf)) return res.status(400).json({error:'Informe o nome e um CPF válido.'});
  const [result]=await pool.execute(
    'INSERT INTO tutores(nome,cpf_criptografado,telefone,email,endereco) VALUES(?,?,?,?,?)',
    [nome.trim(),encryptCPF(cpf),telefone||null,email||null,endereco||null]);
  res.status(201).json({id:result.insertId,ok:true});
}));
app.put('/api/tutores/:id',auth,asyncRoute(async(req,res)=>{
  const {nome,cpf,telefone,email,endereco}=req.body;
  if(!nome?.trim() || !validCPF(cpf)) return res.status(400).json({error:'Informe o nome e um CPF válido.'});
  const [result]=await pool.execute(
    'UPDATE tutores SET nome=?,cpf_criptografado=?,telefone=?,email=?,endereco=? WHERE id=?',
    [nome.trim(),encryptCPF(cpf),telefone||null,email||null,endereco||null,req.params.id]);
  if(!result.affectedRows)return res.status(404).json({error:'Tutor não encontrado.'});
  res.json({ok:true});
}));
app.get('/api/pets',auth,asyncRoute(async(req,res)=>{
  const [rows]=await pool.execute(`SELECT p.id,p.nome,p.especie,p.raca,p.data_nascimento,p.sexo,p.tutor_id,t.nome tutor
    FROM pets p JOIN tutores t ON t.id=p.tutor_id ORDER BY p.nome`);
  res.json(rows);
}));
app.post('/api/pets',auth,asyncRoute(async(req,res)=>{
  const {nome,especie,raca,data_nascimento,sexo,tutor_id}=req.body;
  if(!nome?.trim() || !especie || !tutor_id)return res.status(400).json({error:'Nome, espécie e tutor são obrigatórios.'});
  const [r]=await pool.execute('INSERT INTO pets(nome,especie,raca,data_nascimento,sexo,tutor_id) VALUES(?,?,?,?,?,?)',
    [nome.trim(),especie,raca||null,data_nascimento||null,sexo||null,tutor_id]);
  res.status(201).json({id:r.insertId,ok:true});
}));
app.get('/api/agendamentos',auth,asyncRoute(async(req,res)=>{
  const [rows]=await pool.execute(`SELECT a.id,a.data_agendamento,a.horario,a.motivo,a.status,
    p.id pet_id,p.nome pet_nome,p.especie,p.raca,
    t.id tutor_id,t.nome tutor_nome,t.telefone tutor_telefone,t.email tutor_email
    FROM agendamentos a JOIN pets p ON p.id=a.pet_id JOIN tutores t ON t.id=p.tutor_id
    ORDER BY a.data_agendamento,a.horario`);
  res.json(rows);
}));
app.post('/api/agendamentos',auth,asyncRoute(async(req,res)=>{
  const {pet_id,data_agendamento,horario,motivo}=req.body;
  if(!pet_id || !data_agendamento || !horario)return res.status(400).json({error:'Pet, data e horário são obrigatórios.'});
  const [r]=await pool.execute('INSERT INTO agendamentos(pet_id,data_agendamento,horario,motivo) VALUES(?,?,?,?)',
    [pet_id,data_agendamento,horario,motivo||null]);
  res.status(201).json({id:r.insertId,ok:true});
}));
app.put('/api/agendamentos/:id',auth,asyncRoute(async(req,res)=>{
  const {data_agendamento,horario}=req.body;
  if(!data_agendamento || !horario)return res.status(400).json({error:'Informe a nova data e o horário.'});
  const [r]=await pool.execute('UPDATE agendamentos SET data_agendamento=?,horario=? WHERE id=?',
    [data_agendamento,horario,req.params.id]);
  if(!r.affectedRows)return res.status(404).json({error:'Agendamento não encontrado.'});
  res.json({ok:true});
}));
app.get('/api/dashboard',auth,asyncRoute(async(req,res)=>{
  const [[tutores]]=await pool.query('SELECT COUNT(*) total FROM tutores');
  const [[pets]]=await pool.query('SELECT COUNT(*) total FROM pets');
  const [[agendamentos]]=await pool.query('SELECT COUNT(*) total FROM agendamentos');
  res.json({tutores:tutores.total,pets:pets.total,agendamentos:agendamentos.total});
}));
app.use((err,req,res,next)=>{
  console.error(err);
  if(err.code==='ER_DUP_ENTRY')return res.status(409).json({error:'Já existe um registro com esses dados.'});
  if(err.code==='ER_NO_REFERENCED_ROW_2')return res.status(400).json({error:'Selecione um tutor ou pet existente.'});
  res.status(500).json({error:'Erro interno. Verifique a conexão e os dados informados.'});
});
pool.getConnection().then(c=>{console.log('Conectado ao MySQL.');c.release();})
  .catch(e=>console.error('Falha na conexão MySQL:',e.message));
app.listen(PORT,()=>console.log(`Sistema disponível em http://localhost:${PORT}`));
