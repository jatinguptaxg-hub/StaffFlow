import { seedWorkspace } from "./seed-workspace"
import { PrismaClient } from '@prisma/client'
import { PrismaLibSql } from '@prisma/adapter-libsql'
import { randomBytes,scryptSync } from 'node:crypto'
const prisma=new PrismaClient({adapter:new PrismaLibSql({url:'file:dev.db'})})
const password=process.env.DEMO_PASSWORD||'StaffFlow2026!'
function hash(){const salt=randomBytes(16).toString('hex');return `${salt}:${scryptSync(password,salt,64).toString('hex')}`}
async function main(){
 await prisma.organization.upsert({where:{id:'demo-org'},update:{},create:{id:'demo-org',name:'Nexus Advisory',address:'Sector 44, Gurugram, Haryana · Demo organisation'}})
 await prisma.organization.upsert({where:{id:'demo-org-2'},update:{},create:{id:'demo-org-2',name:'Apex Design Studio',address:'Bengaluru · Separate demo organisation'}})
 const data=[
 {email:'admin@staffflow.com',name:'Aditi Sharma',role:'ADMIN',department:'People & Finance',designation:'HR Administrator',employeeCode:'NX001',salaryPaise:9000000},
 {email:'reviewer@staffflow.com',name:'Vikram Rao',role:'ADMIN',department:'Finance',designation:'Payroll Reviewer',employeeCode:'NX002',salaryPaise:10000000},
 {email:'manager@staffflow.com',name:'Jane Manager',role:'MANAGER',department:'Advisory',designation:'Team Lead',employeeCode:'NX003',salaryPaise:8500000},
 {email:'employee@staffflow.com',name:'John Employee',role:'EMPLOYEE',department:'Advisory',designation:'Senior Analyst',employeeCode:'NX004',salaryPaise:6000000},
 {email:'contractor@staffflow.com',name:'Sam Contractor',role:'CONTRACTOR',department:'Design',designation:'UX Consultant',employeeCode:'NX005',salaryPaise:0},
 {email:'priya@staffflow.com',name:'Priya Mehta',role:'EMPLOYEE',department:'Advisory',designation:'Associate',employeeCode:'NX006',salaryPaise:4500000}
 ]
 const users=[]
 for(const d of data){users.push(await prisma.user.upsert({where:{email:d.email},update:{...d,orgId:'demo-org',passwordHash:hash(),joinedAt:new Date('2026-01-01'),payBasis:d.role==='CONTRACTOR'?'HOURLY':'MONTHLY',hourlyRatePaise:d.role==='CONTRACTOR'?150000:0,deductionPaise:d.role==='CONTRACTOR'?0:180000},create:{...d,type:d.role==='CONTRACTOR'?'CONTRACTOR':'EMPLOYEE',orgId:'demo-org',passwordHash:hash(),joinedAt:new Date('2026-01-01'),payBasis:d.role==='CONTRACTOR'?'HOURLY':'MONTHLY',hourlyRatePaise:d.role==='CONTRACTOR'?150000:0,deductionPaise:d.role==='CONTRACTOR'?0:180000}}))}
 for(const user of users)if(!['ADMIN'].includes(user.role))await prisma.user.update({where:{id:user.id},data:{managerId:user.role==='MANAGER'?users[0].id:users[2].id}})
 await prisma.user.upsert({where:{email:'admin@apex.demo'},update:{},create:{name:'Arjun Kapoor',email:'admin@apex.demo',passwordHash:hash(),role:'ADMIN',type:'EMPLOYEE',orgId:'demo-org-2',employeeCode:'AP001',department:'Operations',designation:'Founder',salaryPaise:7500000,joinedAt:new Date('2026-01-01')}})
 await prisma.client.upsert({where:{id:'demo-client'},update:{},create:{id:'demo-client',orgId:'demo-org',name:'Evergreen Ventures',contact:'Rohan Gupta',email:'rohan@example.com'}})
 await prisma.project.upsert({where:{id:'demo-project'},update:{},create:{id:'demo-project',orgId:'demo-org',clientId:'demo-client',name:'Quarterly finance review',budgetHours:240}})
 for(const [i,date] of ['2026-09-07','2026-09-14','2026-09-21','2026-09-28'].entries())await prisma.timesheet.upsert({where:{id:`demo-ts-${i}`},update:{},create:{id:`demo-ts-${i}`,userId:users[4].id,weekStartDate:new Date(date),hoursWorked:32,status:'APPROVED',projectId:'demo-project',notes:'Client delivery',reviewedBy:users[2].id}})
 await prisma.timesheet.upsert({where:{id:'demo-ts-pending'},update:{},create:{id:'demo-ts-pending',userId:users[3].id,weekStartDate:new Date('2026-10-05'),hoursWorked:40,status:'SUBMITTED',projectId:'demo-project',notes:'Financial reporting and client meetings'}})
 await prisma.leaveRequest.upsert({where:{id:'demo-leave'},update:{},create:{id:'demo-leave',userId:users[5].id,startDate:new Date('2026-10-20'),endDate:new Date('2026-10-22'),type:'VACATION',reason:'Family visit'}})
 await prisma.expense.upsert({where:{id:'demo-expense'},update:{},create:{id:'demo-expense',userId:users[3].id,date:new Date('2026-10-05'),category:'TRAVEL',amountPaise:245000,description:'Client meeting travel'}})
 const docs=[
 {id:'demo-policy-leave',title:'Leave & attendance policy',category:'POLICY',content:'Our demo organisation provides 24 calendar days of paid leave per year. Vacation, sick and personal leave share this allowance. Submit leave requests before your time off. Your assigned approver reviews each request. Pending requests reserve your available balance. Unpaid leave is deducted using calendar days in the payroll month. Clock in and out each working day. This demo policy is illustrative.'},
 {id:'demo-policy-security',title:'Information security & client confidentiality',category:'POLICY',content:'Store client material in the restricted document library. Do not share confidential files outside authorised teams. Report suspected data incidents to the HR administrator. Use unique passwords and lock your device when away. Employees must acknowledge this policy.'},
 {id:'demo-handbook',title:'Welcome to Nexus · Employee handbook',category:'COMPANY',content:'Welcome to Nexus Advisory. Use stafflow to submit your weekly timesheet, request leave, claim business expenses, and download published payslips. Contact People & Finance for help. Payroll is reviewed by two administrators before publication.'},
 {id:'demo-client-doc',title:'Evergreen · Engagement brief',category:'CLIENT',content:'DEMO DOCUMENT\nClient: Evergreen Ventures\nProject: Quarterly finance review\nDeliverables: management accounts review, variance analysis, and board reporting.\nTarget budget: 240 hours.\nClient documents are available to administrators and managers.',clientId:'demo-client'},
 {id:'demo-offer',title:'John · Employment summary',category:'EMPLOYEE',content:'DEMO DOCUMENT\nName: John Employee\nDesignation: Senior Analyst\nDepartment: Advisory\nMonthly base salary: INR 60,000\nApprover: Jane Manager\nStart date: 1 January 2026.',userId:users[3].id}
 ]
 for(const d of docs)await prisma.document.upsert({where:{id:d.id},update:{},create:{...d,orgId:'demo-org',uploadedBy:users[0].id}})
 await seedWorkspace(prisma)
 console.log('Demo organisations, staff, approvers, clients, requests, and policies are ready. Demo password: use DEMO_PASSWORD or the README default.')
}
main().finally(()=>prisma.$disconnect())
