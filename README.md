# PayDaily

**PayDaily** is a web-based Point-of-Sale (POS) and Financial Management Information System built for retail stores. It provides a complete digital solution to track sales, monitor inventory, and view real-time financial performance.

> **Pay + Daily** — "Pay" represents the financial and payment side of the system, while "Daily" reflects the goal of real-time, everyday visibility into the business.

---

## Features

### Core Features

- **Fast Checkout** — Process any sale in under 30 seconds with one-tap product selection, instant price calculation, and receipt printing.
- **Stock Tracking** — Automatic inventory updates after every sale; know what's on your shelves without manual counting.
- **Daily Reports** — Real-time sales reports generated automatically; see best sellers and revenue trends at a glance.
- **Role-Based Access** — Separate views and permissions for Staff (POS only) and Manager (full dashboard access).
- **Works Offline** — No internet? No problem. Everything saves locally using browser storage.

### Premium & Additional Features

- **Interactive Product Images** — Upload product images directly via the Add/Edit modals. They are automatically saved on the server and synced with the POS sale screen in real-time.
- **Clearance Sale Management** — Identify slow-moving items and apply discounts to push inventory.
- **Transaction History** — Complete log of all sales with searchable records.
- **Export to CSV** — Download transaction and sales reports for external analysis.
- **Dark Mode** — Toggle between light and dark themes for comfortable viewing.

---

## Tech Stack

- **Frontend**: HTML5, CSS3, JavaScript (vanilla)
- **Styling**: Custom CSS with CSS variables for theming
- **Icons**: FontAwesome + Custom SVG illustrations
- **Charts**: Chart.js for analytics and reports
- **Fonts**: Plus Jakarta Sans
- **Backend**: Node.js with Express
- **Database**: SQLite3 (persistent storage)

---

## Database Schema (SQLite3)

The backend uses a normalized, persistent **SQLite3** database structure (`server/data/pos_database.sqlite`) consisting of the following tables:

1. **`products`**
   * `id`: INTEGER (Primary Key)
   * `name`: TEXT (Unique)
   * `category`: TEXT
   * `price`: REAL
   * `icon`: TEXT
   * `image`: TEXT (Relative path to uploaded product image)

2. **`cashiers`**
   * `id`: INTEGER (Primary Key)
   * `name`: TEXT (Unique)

3. **`transactions`**
   * `id`: TEXT (Primary Key, e.g. `TX-12345`)
   * `cashier_id`: INTEGER (Foreign Key referencing `cashiers`)
   * `amount`: REAL
   * `cash`: REAL
   * `change`: REAL
   * `timestamp`: INTEGER

4. **`transaction_items`**
   * `id`: INTEGER (Primary Key)
   * `transaction_id`: TEXT (Foreign Key referencing `transactions`)
   * `product_id`: INTEGER (Foreign Key referencing `products`)
   * `quantity`: INTEGER
   * `price`: REAL

---

## Getting Started

### Prerequisites

- Windows OS (for batch file support)
- Modern web browser (Chrome/Edge/Firefox/Safari)
- **No Node.js installation required** — `node.exe` is included

### Quick Start (Recommended)

1. **Clone or download the repository**
   ```bash
   git clone https://github.com/MadCheshiren/PayDaily.git
   cd PayDaily
   ```

2. **Start the server**
   
   Simply double-click **`Start_POS.bat`** or run it from command prompt:
   ```bash
   Start_POS.bat
   ```
   
   This will:
   - Start the local Node.js server (using included `node.exe`)
   - Wait 2 seconds for server boot
   - Open `http://localhost:3000` in your default browser

3. **Stop the server**
   
   Double-click **`Stop_POS.bat`** or run:
   ```bash
   Stop_POS.bat
   ```
   
   This force-stops the Node.js server process.

---

## Project Structure

```
PayDaily/
├── index.html              # Main application (all views)
├── style.css               # Global styles and themes
├── script.js               # Application logic and state management
├── README.md               # Project documentation
├── package.json            # Dependencies
├── .gitignore              # Git ignore rules
├── Start_POS.bat           # One-click server startup
├── Stop_POS.bat            # Server shutdown script
├── node.exe                # Portable Node.js runtime (no install needed)
├── docs/                   # Internal documentation files (ignored)
├── public/                 # Static web assets served by Node
│   ├── images/             # Static logos and assets
│   │   └── products/       # Folder where uploaded product images reside
│   ├── css/
│   │   └── style.css       # Stylesheet
│   └── js/
│       └── script.js       # Main frontend JavaScript
└── server/
    ├── server.js           # Express backend server
    └── data/
        └── pos_database.sqlite # Normalized SQLite database
```

---

## Usage

### Default Login Credentials

| Role | Username | Password |
|------|----------|----------|
| Manager | `manager` | `manager123` |
| Staff | `staff` | `staff123` |

### Manager Dashboard
- View real-time sales metrics and KPIs
- Manage inventory, stock levels, and upload product images
- Review transaction history
- Generate sales reports
- Manage clearance sales and discounts
- Add/remove staff members

### Staff POS
- Quick product search and category filtering
- Add items to cart with one click
- Automatic total calculation
- Cash input with quick denomination buttons
- Printable receipts
- Process refunds

---

## Authors

- **Fraginal**
- **Navarro**
- **Palmero**

BSIT-3 | Web Systems & MIS

---

## License

ISC License
