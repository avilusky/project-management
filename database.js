/**
 * database.js - Firebase Firestore Database
 * מערכת ניהול פרויקטים - חטיבת ביטוחי בריאות וסיעוד
 */

// ============================================
// Database Class - Firebase Firestore
// ============================================

class Database {
    constructor() {
        this.db = null;
        this.utils = null;
        this.employees = [];
        this.projects = [];
        this.tasks = [];
        this.initialized = false;
        this.listeners = [];
    }

    // אתחול החיבור ל-Firebase
    async init() {
        return new Promise((resolve) => {
            if (window.firebaseDB) {
                this.db = window.firebaseDB;
                this.utils = window.firebaseUtils;
                this.setupRealtimeListeners();
                this.resetAndSeedFixedData(); // Reset and seed fixed data
                this.migrateEmployeeNames(); // עדכון שמות עובדים אם נשארו ישנים
                this.initialized = true;
                resolve();
            } else {
                window.addEventListener('firebase-ready', () => {
                    this.db = window.firebaseDB;
                    this.utils = window.firebaseUtils;
                    this.setupRealtimeListeners();
                    this.resetAndSeedFixedData(); // Reset and seed fixed data
                    this.migrateEmployeeNames(); // עדכון שמות עובדים אם נשארו ישנים
                    this.initialized = true;
                    resolve();
                });
            }
        });
    }

    // Migration: עדכון שמות עובדים שנשארו עם השמות הישנים ב-Firestore
    async migrateEmployeeNames() {
        const { doc, updateDoc } = this.utils;
        const nameUpdates = {
            'e2_3': 'שוהם בך',
            'e3_2': 'נועם בנמוזיג',
            'e3_3': 'ידעיה סרוסי'
        };

        // המתנה קצרה לטעינת הנתונים מהמאזין
        setTimeout(async () => {
            for (const [empId, correctName] of Object.entries(nameUpdates)) {
                const employee = this.employees.find(e => e.id === empId);
                if (employee && employee.name !== correctName) {
                    console.log(`Migrating employee ${empId}: "${employee.name}" → "${correctName}"`);
                    await updateDoc(doc(this.db, 'employees', empId), { name: correctName });
                }
            }
        }, 1500);
    }

    async resetAndSeedFixedData() {
        // פונקציה זו בודקת אם כבר יש עובדים ב-Firestore
        // אם כן - מדלגת (חוסכת ~33 פעולות קריאה/כתיבה בכל טעינה)
        // אם לא - יוצרת את הרשימה הקבועה פעם אחת בלבד
        const { doc, setDoc, collection, getDocs } = this.utils;

        // בדיקה אם כבר קיימים עובדים (קריאה אחת בלבד)
        const employeesRef = collection(this.db, 'employees');
        const snapshot = await getDocs(employeesRef);

        if (snapshot.size > 0) {
            console.log('Employees already exist, skipping seed.');
            return;
        }

        console.log('First time setup - seeding fixed employee data...');

        // הגדרת הרשימה הקבועה
        const fixedEmployees = [
            // מנהל חטיבה (חייב להישאר כדי לשמור על המבנה)
            { id: 'e1', name: 'אבי עובדיה', role: 'מנהל חטיבה', department: 'הנהלה', isManager: true, parentId: null },

            // מחלקת ביטוח סיעודי
            { id: 'e2', name: 'אבי לוסקי', role: 'מנהל מחלקת ביטוח סיעודי', department: 'ביטוח סיעודי', isManager: true, parentId: 'e1' },
            { id: 'e2_1', name: 'דותן כהן', role: 'עובד', department: 'ביטוח סיעודי', isManager: false, parentId: 'e2' },
            { id: 'e2_2', name: 'שרה נקמולי', role: 'עובד', department: 'ביטוח סיעודי', isManager: false, parentId: 'e2' },
            { id: 'e2_3', name: 'שוהם בך', role: 'עובד', department: 'ביטוח סיעודי', isManager: false, parentId: 'e2' },

            // מחלקת ביטוחי בריאות
            { id: 'e3', name: 'שירה עמיאור', role: 'מנהלת מחלקת ביטוחי בריאות', department: 'ביטוחי בריאות', isManager: true, parentId: 'e1' },
            { id: 'e3_1', name: 'מיכל צ\'רנוביל', role: 'עובד', department: 'ביטוחי בריאות', isManager: false, parentId: 'e3' },
            { id: 'e3_2', name: 'נועם בנמוזיג', role: 'עובד', department: 'ביטוחי בריאות', isManager: false, parentId: 'e3' },
            { id: 'e3_3', name: 'ידעיה סרוסי', role: 'עובד', department: 'ביטוחי בריאות', isManager: false, parentId: 'e3' },

            // מחלקת ביקורת בריאות
            { id: 'e4', name: 'בנג\'י רוזמן', role: 'מנהל מחלקת ביקורת בריאות', department: 'ביקורת בריאות', isManager: true, parentId: 'e1' },
            { id: 'e4_1', name: 'יונתן גטהון', role: 'עובד', department: 'ביקורת בריאות', isManager: false, parentId: 'e4' },
            { id: 'e4_2', name: 'יהודה צוריאל', role: 'עובד', department: 'ביקורת בריאות', isManager: false, parentId: 'e4' },
            { id: 'e4_3', name: 'שלמה חג\'בי', role: 'עובד', department: 'ביקורת בריאות', isManager: false, parentId: 'e4' },
            { id: 'e4_4', name: 'רזאן אלחסנייה', role: 'סטודנט', department: 'ביקורת בריאות', isManager: false, parentId: 'e4' }
        ];

        const seedPromises = fixedEmployees.map(emp => {
            return setDoc(doc(this.db, 'employees', emp.id), { ...emp, createdAt: new Date().toISOString() });
        });

        await Promise.all(seedPromises);
        console.log('Fixed data seeded successfully.');
    }

    // הגדרת מאזינים בזמן אמת
    setupRealtimeListeners() {
        const { collection, onSnapshot, orderBy, query } = this.utils;

        // מאזין לפרויקטים
        const projectsQuery = query(collection(this.db, 'projects'));
        onSnapshot(projectsQuery, (snapshot) => {
            this.projects = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            }));
            this.notifyListeners('projects');
        });

        // מאזין למשימות
        const tasksQuery = query(collection(this.db, 'tasks'));
        onSnapshot(tasksQuery, (snapshot) => {
            this.tasks = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            }));
            this.notifyListeners('tasks');
        });

        // מאזין לעובדים
        const employeesQuery = query(collection(this.db, 'employees'));
        onSnapshot(employeesQuery, (snapshot) => {
            this.employees = snapshot.docs.map(doc => ({
                id: doc.id,
                ...doc.data()
            }));
            this.notifyListeners('employees');
        });
    }

    // רישום מאזינים לשינויים
    onDataChange(callback) {
        this.listeners.push(callback);
    }

    notifyListeners(type) {
        this.listeners.forEach(cb => cb(type));
    }

    // ============================================
    // פעולות עובדים (Firebase)
    // ============================================

    getEmployees() {
        return this.employees;
    }

    getManagers() {
        // מנהלי מחלקות (כפופים למנהל חטיבה)
        // בהנחה שמנהל חטיבה הוא המנהל העליון ומזהה אותו ידוע או שהוא היחיד בלי הורה
        // כאן נניח שמי שיש לו isManager=true הוא מנהל
        const divisionHead = this.employees.find(e => !e.parentId);
        if (!divisionHead) return this.employees.filter(e => e.isManager);

        return this.employees.filter(e => e.isManager && e.parentId === divisionHead.id);
    }

    getAllManagers() {
        return this.employees.filter(e => e.isManager);
    }

    getEmployeeById(id) {
        return this.employees.find(e => e.id === id);
    }

    getEmployeesByDepartment(department) {
        return this.employees.filter(e => e.department === department);
    }

    getTeamByManager(managerId) {
        return this.employees.filter(e => e.parentId === managerId);
    }

    getAllWorkersAndManagers() {
        // מחזיר את כולם חוץ ממנהל החטיבה (אם רוצים לסנן אותו)
        // או פשוט את כולם
        return this.employees;
    }

    async addEmployee(employee) {
        const { collection, addDoc } = this.utils;
        employee.createdAt = new Date().toISOString();
        const docRef = await addDoc(collection(this.db, 'employees'), employee);
        return { id: docRef.id, ...employee };
    }

    async updateEmployee(id, updates) {
        const { doc, updateDoc } = this.utils;
        const empRef = doc(this.db, 'employees', id);
        await updateDoc(empRef, updates);
        return { id, ...updates };
    }

    async deleteEmployee(id) {
        const { doc, deleteDoc, updateDoc } = this.utils;

        // 1. עדכון עובדים שכפופים לעובד שנמחק (סינון מהזיכרון במקום שאילתת Firestore)
        const teamMembers = this.employees.filter(e => e.parentId === id);
        const updatePromises = teamMembers.map(emp =>
            updateDoc(doc(this.db, 'employees', emp.id), { parentId: null })
        );
        await Promise.all(updatePromises);

        // 2. עדכון פרויקטים שהעובד מנהל (סינון מהזיכרון)
        const managedProjects = this.projects.filter(p => p.managerId === id);
        const projectPromises = managedProjects.map(p =>
            updateDoc(doc(this.db, 'projects', p.id), { managerId: null })
        );
        await Promise.all(projectPromises);

        // 3. עדכון משימות שהעובד אחראי עליהן (סינון מהזיכרון)
        const assignedTasks = this.tasks.filter(t => t.assigneeId === id);
        const taskPromises = assignedTasks.map(t =>
            updateDoc(doc(this.db, 'tasks', t.id), { assigneeId: null })
        );
        await Promise.all(taskPromises);

        // 4. מחיקת העובד
        await deleteDoc(doc(this.db, 'employees', id));
        return true;
    }

    // ============================================
    // פעולות פרויקטים (Firebase)
    // ============================================

    getProjects() {
        return this.projects;
    }

    // פרויקטים שמשמשים כסל למשימות כלליות - לא יוצגו בדשבורד ובKPI
    isPlaceholderProject(project) {
        return project.name && project.name.startsWith('ללא פרויקט');
    }

    getActiveProjects() {
        return this.projects.filter(p => p.status === 'active');
    }

    // פרויקטים פעילים ללא פרויקטי סל (לדשבורד)
    getDisplayProjects() {
        return this.projects.filter(p => p.status === 'active' && !this.isPlaceholderProject(p));
    }

    getProjectById(id) {
        return this.projects.find(p => p.id === id);
    }

    getProjectsByManager(managerId) {
        return this.projects.filter(p => p.managerId === managerId);
    }

    getProjectsByStatus(status) {
        if (status === 'all') return this.projects;
        return this.projects.filter(p => p.status === status);
    }

    async addProject(project) {
        const { collection, addDoc } = this.utils;
        project.createdAt = new Date().toISOString();
        const docRef = await addDoc(collection(this.db, 'projects'), project);
        return { id: docRef.id, ...project };
    }

    async updateProject(id, updates) {
        const { doc, updateDoc } = this.utils;
        const projectRef = doc(this.db, 'projects', id);
        await updateDoc(projectRef, updates);
        return { id, ...updates };
    }

    async deleteProject(id) {
        const { doc, deleteDoc, collection, getDocs, query, where } = this.utils;

        // מחיקת המשימות הקשורות לפרויקט
        const tasksQuery = query(collection(this.db, 'tasks'), where('projectId', '==', id));
        const tasksSnapshot = await getDocs(tasksQuery);
        const deletePromises = tasksSnapshot.docs.map(taskDoc =>
            deleteDoc(doc(this.db, 'tasks', taskDoc.id))
        );
        await Promise.all(deletePromises);

        // מחיקת הפרויקט
        await deleteDoc(doc(this.db, 'projects', id));
        return true;
    }

    // ============================================
    // פעולות משימות (Firebase)
    // ============================================

    getTasks() {
        return this.tasks;
    }

    getTaskById(id) {
        return this.tasks.find(t => t.id === id);
    }

    getTasksByProject(projectId) {
        if (projectId === 'all') return this.tasks;
        return this.tasks.filter(t => t.projectId === projectId);
    }

    getTasksByAssignee(assigneeId) {
        if (assigneeId === 'all') return this.tasks;
        return this.tasks.filter(t => t.assigneeId === assigneeId);
    }

    getTasksByStatus(status) {
        if (status === 'all') return this.tasks;
        return this.tasks.filter(t => t.status === status);
    }

    getInProgressTasks() {
        return this.tasks.filter(t => t.status === 'in-progress');
    }

    getPendingTasks() {
        return this.tasks.filter(t => t.status === 'pending');
    }

    getOverdueTasks() {
        const today = new Date().toISOString().split('T')[0];
        return this.tasks.filter(t => t.dueDate < today && t.status !== 'completed');
    }

    getUpcomingTasks(days = 7) {
        const today = new Date();
        const futureDate = new Date(today);
        futureDate.setDate(today.getDate() + days);

        const todayStr = today.toISOString().split('T')[0];
        const futureDateStr = futureDate.toISOString().split('T')[0];

        return this.tasks.filter(t =>
            t.dueDate >= todayStr &&
            t.dueDate <= futureDateStr &&
            t.status !== 'completed'
        ).sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
    }

    async addTask(task) {
        const { collection, addDoc } = this.utils;
        task.createdAt = new Date().toISOString();
        const docRef = await addDoc(collection(this.db, 'tasks'), task);
        return { id: docRef.id, ...task };
    }

    async updateTask(id, updates) {
        const { doc, updateDoc } = this.utils;
        const taskRef = doc(this.db, 'tasks', id);
        await updateDoc(taskRef, updates);
        return { id, ...updates };
    }

    async deleteTask(id) {
        const { doc, deleteDoc } = this.utils;
        await deleteDoc(doc(this.db, 'tasks', id));
        return true;
    }

    // ============================================
    // סטטיסטיקות
    // ============================================

    getStats() {
        return {
            totalProjects: this.getDisplayProjects().length,
            pendingTasks: this.getPendingTasks().length,
            inProgressTasks: this.getInProgressTasks().length,
            overdueTasks: this.getOverdueTasks().length
        };
    }
}

// יצירת מופע גלובלי של מסד הנתונים
const db = new Database();
