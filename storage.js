const firebaseConfig = {
  apiKey: "AIzaSyBcjbR7Qu7M-RnHUtLJ9zeehILqQHYLw4E",
  authDomain: "whatsapp-c10ef.firebaseapp.com",
  databaseURL: "https://whatsapp-c10ef-default-rtdb.firebaseio.com",
  projectId: "whatsapp-c10ef",
  storageBucket: "whatsapp-c10ef.firebasestorage.app",
  messagingSenderId: "675053106773",
  appId: "1:675053106773:web:b7078468691a07ecfec6dc",
  measurementId: "G-89Z8WBJ3R0"
};

// Initialize Firebase
firebase.initializeApp(firebaseConfig);
const analytics = firebase.analytics();
const database = firebase.database();

class RetroDB {
    constructor() {
        this.cache = {
            tasks: [],
            notes: []
        };
    }

    async init() {
        return new Promise((resolve) => {
            let initialLoadCount = 0;
            const checkResolve = () => {
                initialLoadCount++;
                if (initialLoadCount >= 2) resolve();
            };

            // Setup real-time listeners for "instant sync"
            const tasksRef = database.ref('tasks');
            tasksRef.on('value', (snapshot) => {
                const data = snapshot.val() || {};
                const tasksList = Object.values(data);
                tasksList.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
                this.cache.tasks = tasksList;
                window.dispatchEvent(new Event('db-sync'));
                if (initialLoadCount < 2) checkResolve();
            }, (error) => {
                console.error("Firebase Tasks read failed:", error);
                if (initialLoadCount < 2) checkResolve();
            });

            const notesRef = database.ref('notes');
            notesRef.on('value', (snapshot) => {
                const data = snapshot.val() || {};
                const notesList = Object.values(data);
                notesList.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
                this.cache.notes = notesList;
                window.dispatchEvent(new Event('db-sync'));
                if (initialLoadCount < 2) checkResolve();
            }, (error) => {
                console.error("Firebase Notes read failed:", error);
                if (initialLoadCount < 2) checkResolve();
            });
        });
    }

    async add(storeName, item) {
        if (!item.id) {
            item.id = Date.now().toString() + Math.random().toString(36).substring(2, 9);
        }
        item.createdAt = item.createdAt || new Date().toISOString();
        item.updatedAt = new Date().toISOString();
        
        await database.ref(`${storeName}/${item.id}`).set(item);
        return item;
    }

    async update(storeName, item) {
        item.updatedAt = new Date().toISOString();
        await database.ref(`${storeName}/${item.id}`).set(item);
        return item;
    }

    async delete(storeName, id) {
        await database.ref(`${storeName}/${id}`).remove();
    }

    async getAll(storeName) {
        return this.cache[storeName] || [];
    }
}

window.db = new RetroDB();
