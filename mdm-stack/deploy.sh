#!/bin/bash
# NanoMDM Deployment Script for hashmap.online
# VPS IP: 72.61.235.229

set -e

echo "================================"
echo "  NanoMDM Deployment Script"
echo "  Domain: hashmap.online"
echo "================================"

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# Check if running as root
if [ "$EUID" -ne 0 ]; then
    echo -e "${YELLOW}Please run as root (sudo)${NC}"
    exit 1
fi

# Step 1: Install Docker if not present
echo -e "\n${GREEN}[1/7] Checking Docker installation...${NC}"
if ! command -v docker &> /dev/null; then
    echo "Installing Docker..."
    curl -fsSL https://get.docker.com | sh
    systemctl enable docker
    systemctl start docker
fi

# Step 2: Install Docker Compose if not present
echo -e "\n${GREEN}[2/7] Checking Docker Compose...${NC}"
if ! command -v docker-compose &> /dev/null && ! docker compose version &> /dev/null; then
    echo "Installing Docker Compose..."
    apt-get update && apt-get install -y docker-compose-plugin
fi

# Step 3: Create project directory
echo -e "\n${GREEN}[3/7] Setting up project directory...${NC}"
mkdir -p /opt/nanomdm
cd /opt/nanomdm

# Note: The files should be uploaded here
echo "Project directory: /opt/nanomdm"

# Step 4: Initialize SCEP if needed
echo -e "\n${GREEN}[4/7] Initializing SCEP CA...${NC}"
if [ ! -f "./scep-data/ca.pem" ]; then
    mkdir -p scep-data
    docker run --rm -v "$(pwd)/scep-data:/depot" ghcr.io/micromdm/scep:latest ca -init
    # Convert to PEM format for NanoMDM
    docker run --rm -v "$(pwd)/scep-data:/depot" ghcr.io/micromdm/scep:latest ca -init 2>/dev/null || true
    if [ -f "./scep-data/depot/ca.pem" ]; then
        cp ./scep-data/depot/ca.pem ./scep-data/ca.pem
    fi
    echo "SCEP CA initialized"
else
    echo "SCEP CA already exists"
fi

# Step 5: Start the stack
echo -e "\n${GREEN}[5/7] Starting Docker containers...${NC}"
docker compose up -d

# Wait for services to be ready
echo "Waiting for services to start..."
sleep 15

# Step 6: Get SCEP CA certificate
echo -e "\n${GREEN}[6/7] Retrieving SCEP CA certificate...${NC}"
curl -s "http://localhost:8080/scep?operation=GetCACert" | openssl x509 -inform DER -out ./scep-data/ca.pem 2>/dev/null || echo "CA cert may already exist"

# Restart nanomdm to pick up the CA
docker compose restart nanomdm
sleep 5

# Step 7: Upload Push Certificate
echo -e "\n${GREEN}[7/7] Uploading Push Certificate to NanoMDM...${NC}"
if [ -f "./push-certs/push.pem" ] && [ -f "./push-certs/push.key" ]; then
    RESULT=$(cat ./push-certs/push.pem ./push-certs/push.key | curl -s -T - -u nanomdm:MDM_API_b3294a2f6e5f97b9b6095f6c 'http://localhost:9000/v1/pushcert')
    echo "Push cert upload result: $RESULT"
else
    echo -e "${YELLOW}Push certificates not found in ./push-certs/${NC}"
    echo "Please copy push.pem and push.key to ./push-certs/ and run:"
    echo "cat ./push-certs/push.pem ./push-certs/push.key | curl -T - -u nanomdm:MDM_API_b3294a2f6e5f97b9b6095f6c 'http://localhost:9000/v1/pushcert'"
fi

echo ""
echo "================================"
echo -e "${GREEN}  Deployment Complete!${NC}"
echo "================================"
echo ""
echo "Your MDM server is now available at:"
echo "  https://hashmap.online"
echo ""
echo "Enrollment profile download:"
echo "  https://hashmap.online/enroll.mobileconfig"
echo ""
echo "API Key: MDM_API_b3294a2f6e5f97b9b6095f6c"
echo ""
echo "To check status:"
echo "  docker compose ps"
echo "  docker compose logs -f"
echo ""
