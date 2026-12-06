resource "azurerm_kubernetes_cluster" "dev" {
  name                = var.aks_name
  location            = azurerm_resource_group.dev.location
  resource_group_name = azurerm_resource_group.dev.name

  dns_prefix = var.aks_dns_prefix
  sku_tier   = "Free"

  default_node_pool {
    name       = "system"
    node_count = var.aks_node_count
    vm_size    = var.aks_vm_size

    os_sku = "Ubuntu"


    upgrade_settings {
      max_surge = "10%"
    }
  }


  identity {
    type = "SystemAssigned"
  }

  role_based_access_control_enabled = true

  key_vault_secrets_provider {
    secret_rotation_enabled = true
  }




  tags = {
    application = "candlesticks"
    environment = "dev"
  }
}


data "azurerm_client_config" "current" {}

resource "azurerm_key_vault" "dev" {
  name                = var.key_vault_name
  location            = azurerm_resource_group.dev.location
  resource_group_name = azurerm_resource_group.dev.name

  tenant_id = data.azurerm_client_config.current.tenant_id
  sku_name  = "standard"

  rbac_authorization_enabled = true

  soft_delete_retention_days = 7
  purge_protection_enabled   = true
}

resource "azurerm_role_assignment" "aks_keyvault_reader" {
  scope                = azurerm_key_vault.dev.id
  role_definition_name = "Key Vault Secrets User"

  principal_id = azurerm_kubernetes_cluster.dev.key_vault_secrets_provider[0].secret_identity[0].object_id
}
