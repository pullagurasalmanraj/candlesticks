
# 1. Public IP for SSH access
resource "azurerm_public_ip" "app" {
  name                = var.public_ip_name
  location            = azurerm_resource_group.dev.location
  resource_group_name = azurerm_resource_group.dev.name
  domain_name_label   = var.website_dns_label
  allocation_method   = "Static"
  sku                 = "Standard"

  tags = {
    application = "candlesticks"
    environment = var.environment
  }
}

# 2. Network Interface for Ubuntu VM
resource "azurerm_network_interface" "app" {
  name                = var.nic_name
  location            = azurerm_resource_group.dev.location
  resource_group_name = azurerm_resource_group.dev.name

  ip_configuration {
    name                          = "internal"
    subnet_id                     = azurerm_subnet.app.id
    private_ip_address_allocation = "Dynamic"

  }

  tags = {
    application = "candlesticks"
    environment = var.environment
  }
}

# 3. Ubuntu Linux VM
resource "azurerm_linux_virtual_machine" "app" {
  name                = var.vm_name
  location            = azurerm_resource_group.dev.location
  resource_group_name = azurerm_resource_group.dev.name
  size                = var.vm_size

  admin_username                  = var.admin_username
  disable_password_authentication = true

  network_interface_ids = [
    azurerm_network_interface.app.id
  ]

  admin_ssh_key {
    username   = var.admin_username
    public_key = file(pathexpand(var.ssh_public_key_path))
  }

  os_disk {
    caching              = "ReadWrite"
    storage_account_type = "Standard_LRS"
    disk_size_gb         = 30
  }

  source_image_reference {
    publisher = "Canonical"
    offer     = "ubuntu-24_04-lts"
    sku       = "server"
    version   = "latest"
  }

  tags = {
    application = "candlesticks"
    environment = var.environment
  }
}

