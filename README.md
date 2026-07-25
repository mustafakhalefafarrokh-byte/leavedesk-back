# الخلفية (Backend)

واجهة Express + Prisma + PostgreSQL لمكتب الإجازات.

## الأدوار

- `manager` — المدير
- `branch_head` — رئيس فرع المحافظة
- `employee` — موظف تابع لـ `managedById`

## التشغيل

```bash
npm install
npx prisma migrate deploy
npm run db:seed
npm run dev
```

## البذرة

| الدور | البريد | كلمة المرور |
|------|--------|-------------|
| المدير | `manager@company.com` | `Manager123!` |
| رئيس فرع | `branch@company.com` | `Branch123!` |
| موظف الفرع | `employee@company.com` | `Employee123!` |
| موظف المدير | `emp-manager@company.com` | `Employee123!` |

## النشر على Railway

بعد الدفع: migrate + seed يعملان من أمر البدء.  
راجع [../docs/DEPLOY.md](../docs/DEPLOY.md).
