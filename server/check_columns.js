const { Pool } = require('pg'); 
const pool = new Pool({ connectionString: 'postgresql://postgres:Admin@123@localhost:5432/taskmanager' }); 
pool.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'users';")
.then(res => { console.log(res.rows.map(r => r.column_name)); process.exit(0); })
.catch(console.error);
