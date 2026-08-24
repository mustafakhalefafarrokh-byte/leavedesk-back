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

تسجيل الدخول بـ **اسم المستخدم**:

| الدور | اسم المستخدم | كلمة المرور |
|------|--------------|-------------|
| المدير | `manager` | `Manager123!` |
| رئيس فرع | `branch` | `Branch123!` |
| موظف الفرع | `employee` | `Employee123!` |
| موظف المدير | `emp_manager` | `Employee123!` |

صلاحيات التفويض (لموظفي المدير/رئيس الفرع فقط): عرض طلبات الفريق، اعتماد/رفض، إضافة/تعديل الموظفين.

الإجازة الساعية: افتراضياً 7 ساعات = يوم إجازة إدارية (يضبطها المدير من أنواع الإجازات).

## النشر على Railway

بعد الدفع: migrate + seed يعملان من أمر البدء.  
راجع [../docs/DEPLOY.md](../docs/DEPLOY.md).
