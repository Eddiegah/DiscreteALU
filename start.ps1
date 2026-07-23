# DiscreteALU — Start everything locally
# Usage: .\start.ps1

Write-Host "Starting DiscreteALU..." -ForegroundColor Cyan

# 1. Backend
Write-Host "[1/2] Starting backend on http://localhost:8000 ..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command",
    "cd '$PSScriptRoot\backend'; & '$PSScriptRoot\venv\Scripts\python.exe' -m uvicorn main:app --reload --port 8000"

Start-Sleep -Seconds 3

# 2. Frontend
Write-Host "[2/2] Starting frontend on http://localhost:3000 ..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command",
    "cd '$PSScriptRoot\visualizer'; npm run dev"

Write-Host ""
Write-Host "Both servers starting in separate windows." -ForegroundColor Green
Write-Host "  Backend:  http://localhost:8000"
Write-Host "  Frontend: http://localhost:3000"
Write-Host "  API docs: http://localhost:8000/docs"
