
# 1. Create Network Security Group
resource "azurerm_network_security_group" "app" {
  name                = var.nsg_name
  location            = azurerm_resource_group.dev.location
  resource_group_name = azurerm_resource_group.dev.name

  # 2. Allow SSH only from trusted public IP
  security_rule {
    name                       = "Allow-SSH-Trusted-IP"
    priority                   = 100
    direction                  = "Inbound"
    access                     = "Allow"
    protocol                   = "Tcp"
    source_port_range          = "*"
    destination_port_range     = "22"
    source_address_prefix      = var.ssh_source_cidr
    destination_address_prefix = "*"
  }

  tags = {
    application = "candlesticks"
    environment = var.environment
  }
}

# 3. Associate NSG with application subnet
resource "azurerm_subnet_network_security_group_association" "app" {
  subnet_id                 = azurerm_subnet.app.id
  network_security_group_id = azurerm_network_security_group.app.id
}
