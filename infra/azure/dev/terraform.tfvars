subscription_id     = "140d603a-d72b-4d4b-8b3d-cd7c9a642b81"
resource_group_name = "rg-candlesticks-dev"
location            = "swedencentral"
environment         = "dev"

vnet_name          = "vnet-candlesticks-dev"
vnet_address_space = ["10.10.0.0/16"]

subnet_name             = "snet-app"
subnet_address_prefixes = ["10.10.1.0/24"]
nsg_name                = "nsg-candlesticks-dev"

ssh_source_cidr     = "192.140.152.26/32"
public_ip_name      = "pip-candlesticks-dev"
nic_name            = "nic-candlesticks-dev"
vm_name             = "vm-candlesticks-dev"
vm_size             = "Standard_B2ls_v2"
admin_username      = "azureadmin"
ssh_public_key_path = "~/.ssh/candlesticks_azure.pub"
acr_name            = "candlesticksdev551acr"
acr_sku             = "Basic"
website_dns_label   = "candlesticks-dev551"
aks_name            = "aks-candlesticks-dev"
aks_dns_prefix      = "candlesticks-dev"
aks_node_count      = 1
aks_vm_size         = "Standard_D2s_v5"
key_vault_name      = "kv-candlesticks-dev551"
