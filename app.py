from fastapi import FastAPI, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from roboflow import Roboflow
import shutil
import os

app = FastAPI()

# Enable CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Roboflow setup
rf = Roboflow(api_key="x8IUmL1M0V6JzR0UVSWi")

project = rf.workspace().project("textile-ofqd1-dufrn")

model = project.version(1).model


@app.post("/predict")
async def predict(file: UploadFile = File(...)):

    temp_file = f"temp_{file.filename}"

    with open(temp_file, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    prediction = model.predict(temp_file).json()

    os.remove(temp_file)

    return prediction