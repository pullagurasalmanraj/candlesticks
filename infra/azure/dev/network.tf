
resource "azurerm_virtual_network" "dev" {
  name                = var.vnet_name
  location            = var.location
  resource_group_name = azurerm_resource_group.dev.name
  address_space       = var.vnet_address_space

  tags = {
    environment = var.environment
    application = "candlesticks"
  }
}

resource "azurerm_subnet" "app" {
  name                 = var.subnet_name
  resource_group_name  = azurerm_resource_group.dev.name
  virtual_network_name = azurerm_virtual_network.dev.name
  address_prefixes     = var.subnet_address_prefixes
}
